
const express = require("express");
const cors = require("cors");
const axios = require("axios");
const { spawn } = require("child_process");
const app = express();

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const API_KEY = process.env.GEOAPIFY_API_KEY;

const geoapify = axios.create({
    baseURL: "https://api.geoapify.com",
    timeout: 15000
});

// HEALTH CHECK
app.get("/health", (req, res) => {
    res.status(200).json({
        status: "UP",
        service: "Smart Tour Guide Backend"
    });
});

// SEARCH CITY AND TOURIST PLACES
app.get("/search", async (req, res) => {
    try {
        const city = req.query.city?.trim();

        if (!city) {
            return res.status(400).json({
                error: "Please enter a city"
            });
        }

        if (!API_KEY) {
            return res.status(500).json({
                error: "Geoapify API key is not configured"
            });
        }

        // STEP 1: GEOCODING
        const geoResponse = await geoapify.get(
            "/v1/geocode/search",
            {
                params: {
                    text: city,
                    format: "json",
                    limit: 1,
                    apiKey: API_KEY
                }
            }
        );

        const location = geoResponse.data.results?.[0];

        if (!location) {
            return res.status(404).json({
                error: "City not found"
            });
        }

        const lat = location.lat;
        const lon = location.lon;

        // STEP 2: FIND TOURIST PLACES
        
        // STEP 2: FIND FAMOUS TOURIST ATTRACTIONS
        const placesResponse = await geoapify.get(
            "/v2/places",
            {
                params: {
                    categories:
                        "tourism.sights,entertainment.museum,leisure.park,tourism.attraction",
                    filter: `circle:${lon},${lat},10000`,
                    limit: 50,
                    apiKey: API_KEY
                }
            }
        );

        const features = placesResponse.data.features || [];

        const seen = new Set();

        const places = features
            .map(feature => feature.properties)
            .filter(place => {
                if (!place.name || place.lat == null || place.lon == null) {
                    return false;
                }

                const categories = place.categories || [];

                // Remove individual statues and sculptures
                if (categories.some(category =>
                    category.includes(".statue") ||
                    category.includes(".sculpture") ||
                    category.includes(".mural")
                )) {
                    return false;
                }

                const key = `${place.name.toLowerCase()}_${place.lat}_${place.lon}`;

                if (seen.has(key)) return false;

                seen.add(key);
                return true;
            })
            .map(place => {
                const categories = place.categories || [];

                let score = 10;

                if (categories.some(c => c.includes("museum"))) score += 90;
                if (categories.some(c => c.includes(".fort"))) score += 100;
                if (categories.some(c => c.includes(".castle"))) score += 100;
                if (categories.some(c => c.includes("archaeological_site"))) score += 90;
                if (categories.some(c => c.includes(".building"))) score += 60;
                if (categories.some(c => c.includes("place_of_worship"))) score += 50;
                if (categories.some(c => c.includes("leisure.park"))) score += 45;
                if (categories.some(c => c.includes("viewpoint"))) score += 40;

                return {
                    name: place.name,
                    address: place.formatted || "Address unavailable",
                    lat: place.lat,
                    lon: place.lon,
                    categories,
                    score
                };
            })
            .sort((a, b) => b.score - a.score)
            .slice(0, 20);

        // STEP 3: RESPONSE
        res.status(200).json({
            city,
            coordinates: {
                lat,
                lon
            },
            totalPlaces: places.length,
            places
        });

    } catch (error) {
        console.error(
            "Geoapify API Error:",
            error.response?.data || error.message
        );

        if (error.response) {
            return res.status(502).json({
                error: "Geoapify API request failed",
                details:
                    error.response.data?.message ||
                    error.response.data?.error ||
                    "External API error",
                apiStatus: error.response.status
            });
        }

        if (error.code === "ECONNABORTED") {
            return res.status(504).json({
                error: "Geoapify request timed out"
            });
        }

        res.status(500).json({
            error: "Unable to connect to Geoapify"
        });
    }
});

app.post("/optimize-route", (req, res) => {
    const places = req.body.places;

    if (!Array.isArray(places) || places.length === 0 || places.length > 100) {
        return res.status(400).json({
            error: "Provide between 1 and 100 places"
        });
    }

    for (const place of places) {
        const lat = Number(place.lat);
        const lon = Number(place.lon);

        if (
            place.lat == null || place.lon == null ||
            !Number.isFinite(lat) ||
            !Number.isFinite(lon) ||
            lat < -90 || lat > 90 ||
            lon < -180 || lon > 180
        ) {
            return res.status(400).json({
                error: "Invalid coordinates"
            });
        }
    }

    const input = places.length + "\n" +
        places.map(place =>
            `${Number(place.lat)} ${Number(place.lon)}`
        ).join("\n");

    const optimizer = spawn("./route_optimizer", [], {
        cwd: __dirname
    });

    let output = "";

    optimizer.stdout.on("data", data => {
        output += data.toString();
    });

    optimizer.on("error", error => {
        console.error("C++ execution error:", error);
        if (!res.headersSent) {
            res.status(500).json({
                error: "Could not start C++ optimizer"
            });
        }
    });

    optimizer.on("close", code => {
        if (res.headersSent) return;

        if (code !== 0) {
            return res.status(500).json({
                error: "C++ optimization failed"
            });
        }

        const order = output.trim().split(/\s+/).map(Number);

        if (
            order.length !== places.length ||
            order.some(i => !Number.isInteger(i) || i < 0 || i >= places.length) ||
            new Set(order).size !== places.length
        ) {
            return res.status(500).json({
                error: "Invalid C++ route output"
            });
        }

        const route = order.map(index => ({
            ...places[index],
            originalIndex: index
        }));

        res.json({
            algorithm: "Greedy Nearest Neighbour",
            totalPlaces: route.length,
            route
        });
    });

    optimizer.stdin.end(input);
});

// START SERVER
app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
