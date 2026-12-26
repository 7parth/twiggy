from math import asin, ceil, cos, radians, sin, sqrt
from threading import Lock
from time import monotonic
from uuid import UUID

import httpx
from fastapi import HTTPException
from pydantic import Field

from ..config import settings
from ..contracts import City, Schema

# Approximate reference points for reproducible city-only orders and manual locality selection.
LOCALITIES = {
    "Bengaluru": {
        "Central": (12.9716, 77.5946),
        "Indiranagar": (12.9784, 77.6408),
        "Koramangala": (12.9352, 77.6245),
    },
    "Chennai": {
        "Central": (13.0827, 80.2707),
        "Adyar": (13.0067, 80.2572),
        "T Nagar": (13.0418, 80.2341),
    },
    "Delhi": {
        "Central": (28.6139, 77.2090),
        "Saket": (28.5245, 77.2066),
        "Hauz Khas": (28.5494, 77.2001),
    },
    "Mumbai": {
        "Central": (19.0760, 72.8777),
        "Bandra": (19.0607, 72.8362),
        "Andheri": (19.1136, 72.8697),
    },
    "Hyderabad": {
        "Central": (17.3850, 78.4867),
        "Gachibowli": (17.4401, 78.3489),
        "Jubilee Hills": (17.4325, 78.4073),
    },
    "Pune": {
        "Central": (18.5204, 73.8567),
        "Kothrud": (18.5074, 73.8077),
        "Baner": (18.5590, 73.7868),
    },
}


def coordinates(city, locality):
    if locality not in LOCALITIES.get(city, {}):
        raise HTTPException(422, "UNKNOWN_LOCALITY")
    return LOCALITIES[city][locality]


def distance(origin, target):
    lat, lng = origin
    a, b = radians(lat), radians(target[0])
    h = sin((b - a) / 2) ** 2 + cos(a) * cos(b) * sin(radians(target[1] - lng) / 2) ** 2
    return 2 * 6371 * asin(sqrt(h))


def travel_minutes(restaurant, address):
    dest = (
        lookup(address.city, address.place_id)
        if address.place_id
        else coordinates(address.city, address.locality)
    )
    return ceil(distance(dest, (restaurant.lat, restaurant.lng)) * 60 / 20)


class PlaceSearch(Schema):
    city: City
    query: str = Field(min_length=3, max_length=160)
    session_token: UUID


def google(method, path, mask, **options):
    key = settings.google_places_api_key.get_secret_value()
    if not key:
        raise HTTPException(503, "USE_LOCALITY_SELECTION")
    try:
        with httpx.Client(trust_env=False, timeout=4) as client:
            response = client.request(
                method,
                "https://places.googleapis.com/v1/places" + path,
                headers={"X-Goog-Api-Key": key, "X-Goog-FieldMask": mask},
                **options,
            )
            response.raise_for_status()
            return response.json()
    except (httpx.HTTPError, ValueError) as error:
        raise HTTPException(503, "PLACES_UNAVAILABLE") from error


def autocomplete(data):
    lat, lng = coordinates(data.city, "Central")
    result = google(
        "POST",
        ":autocomplete",
        "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text",
        json={
            "input": data.query,
            "sessionToken": str(data.session_token),
            "includedRegionCodes": ["in"],
            "locationRestriction": {
                "circle": {"center": {"latitude": lat, "longitude": lng}, "radius": 35000}
            },
        },
    )
    predictions = [
        e["placePrediction"] for e in result.get("suggestions", []) if "placePrediction" in e
    ]
    return [{"place_id": p["placeId"], "label": p["text"]["text"]} for p in predictions]


# Only Place IDs are durable. Discard coordinates after 30 minutes.
_cache = {}
_lock = Lock()


def purge_locations():
    with _lock:
        for key, (expires, _) in list(_cache.items()):
            if expires <= monotonic():
                del _cache[key]


def lookup(city, place_id, session_token=None):
    with _lock:
        expiry, point = _cache.get((city, place_id), (0, None))
        if point and expiry > monotonic() and not session_token:
            return point
    details = google(
        "GET",
        "/" + place_id,
        "location",
        params={"sessionToken": str(session_token)} if session_token else {},
    )
    location = details.get("location")
    if not location:
        raise HTTPException(422, "UNKNOWN_PLACE")
    point = location["latitude"], location["longitude"]
    if distance(point, coordinates(city, "Central")) > 35:
        raise HTTPException(422, "OUTSIDE_DELIVERY_CITY")
    with _lock:
        _cache[(city, place_id)] = (monotonic() + 1800, point)
    return point
