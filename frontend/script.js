// Backend API address for the current local Docker setup.
const API_BASE_URL = "http://localhost:5000";

let map = null;
let mapMarkers = null;
let mapRoute = null;

const statusDiv = document.getElementById("status");
const resultsDiv = document.getElementById("results");
const searchButton = document.getElementById("searchButton");

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

async function searchCity() {
    const city = document.getElementById("cityInput").value.trim();

    if (!city) {
        statusDiv.innerHTML = '<span class="error">Please enter a city name.</span>';
        return;
    }

    searchButton.disabled = true;
    searchButton.textContent = "Searching...";
    resultsDiv.innerHTML = "";
    statusDiv.textContent = "Searching Geoapify for tourist attractions...";

    try {
        // STEP 1: GET ATTRACTIONS
        const response = await fetch(
            `${API_BASE_URL}/search?city=${encodeURIComponent(city)}`
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Attraction search failed");
        }

        const places = data.places || [];

        if (places.length === 0) {
            throw new Error("No tourist attractions found in this city.");
        }

        // STEP 2: OPTIMIZE USING C++
        statusDiv.textContent = "C++ is calculating the optimized route...";

        const optimizeResponse = await fetch(
            `${API_BASE_URL}/optimize-route`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ places })
            }
        );

        const optimizedData = await optimizeResponse.json();

        if (!optimizeResponse.ok) {
            throw new Error(
                optimizedData.error || "C++ route optimization failed"
            );
        }

        const optimizedPlaces = optimizedData.route;

        if (!Array.isArray(optimizedPlaces) || optimizedPlaces.length === 0) {
            throw new Error("The optimizer returned an empty route.");
        }

        // STEP 3: DISPLAY STATISTICS
        let html = `
            <div class="stats">
                <div class="stat-card">
                    <h2>${places.length}</h2>
                    <p>Attractions Found</p>
                </div>
                <div class="stat-card">
                    <h2>${optimizedPlaces.length}</h2>
                    <p>Optimized Stops</p>
                </div>
                <div class="stat-card">
                    <h2>C++</h2>
                    <p>Route Optimizer</p>
                </div>
            </div>
        `;

        // STEP 4: ATTRACTION CARDS
        html += `
            <section class="section" id="attractions">
                <h2 class="section-title">
                    🌍 Tourist Attractions in ${escapeHTML(data.city)}
                </h2>
                <div class="grid">
        `;

        places.forEach(place => {
            html += `
                <div class="card">
                    <h3>📍 ${escapeHTML(place.name)}</h3>
                    <p>${escapeHTML(place.address)}</p>
                </div>
            `;
        });

        html += `
                </div>
            </section>
        `;

        // STEP 5: OPTIMIZED ITINERARY
        html += `
            <section class="section">
                <h2 class="section-title">🗺️ C++ Optimized Travel Itinerary</h2>
                <p style="color:#94a3b8;margin-bottom:20px;">
                    Algorithm: ${escapeHTML(optimizedData.algorithm)}
                </p>
                <div class="grid">
        `;

        optimizedPlaces.forEach((place, index) => {
            html += `
                <div class="card">
                    <span class="stop-number">STOP ${index + 1}</span>
                    <h3>📍 ${escapeHTML(place.name)}</h3>
                    <p>${escapeHTML(place.address)}</p>
                </div>
            `;
        });

        html += `
                </div>
            </section>
        `;

        resultsDiv.innerHTML = html;

        // STEP 6: VALIDATE COORDINATES
        const validPlaces = optimizedPlaces.filter(place =>
            place.lat != null &&
            place.lon != null &&
            Number.isFinite(Number(place.lat)) &&
            Number.isFinite(Number(place.lon)) &&
            Number(place.lat) >= -90 &&
            Number(place.lat) <= 90 &&
            Number(place.lon) >= -180 &&
            Number(place.lon) <= 180
        );

        if (validPlaces.length === 0) {
            throw new Error("No valid coordinates available for the map.");
        }

        // STEP 7: REMOVE PREVIOUS MAP
        if (map !== null) {
            map.remove();
            map = null;
        }

        // STEP 8: CREATE MAP
        const centerLat = Number(data.coordinates?.lat ?? validPlaces[0].lat);
        const centerLon = Number(data.coordinates?.lon ?? validPlaces[0].lon);

        map = L.map("map").setView([centerLat, centerLon], 12);

        L.tileLayer(
            "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
            {
                maxZoom: 19,
                attribution: "&copy; OpenStreetMap contributors"
            }
        ).addTo(map);

        mapMarkers = L.featureGroup().addTo(map);

        const routePoints = [];

        // STEP 9: ADD OPTIMIZED MARKERS
        validPlaces.forEach((place, index) => {
            const coordinates = [
                Number(place.lat),
                Number(place.lon)
            ];

            routePoints.push(coordinates);

            L.marker(coordinates)
                .addTo(mapMarkers)
                .bindPopup(`
                    <b>Stop ${index + 1}: ${escapeHTML(place.name)}</b>
                    <br>
                    ${escapeHTML(place.address)}
                `);
        });

        // STEP 10: DRAW OPTIMIZED ROUTE
        if (routePoints.length > 1) {
            mapRoute = L.polyline(routePoints, {
                color: "#0284c7",
                weight: 5,
                opacity: 0.9,
                dashArray: "10,8"
            }).addTo(map);
        }

        map.fitBounds(mapMarkers.getBounds().pad(0.15));

        setTimeout(() => map.invalidateSize(), 200);

        statusDiv.textContent =
            `Successfully found ${places.length} attractions and generated a C++ optimized itinerary for ${data.city}.`;

        console.log("City:", data.city);
        console.log("Algorithm:", optimizedData.algorithm);
        console.log("Optimized route:", optimizedPlaces);

    } catch (error) {
        console.error("Smart Tour Guide error:", error);

        statusDiv.innerHTML =
            `<span class="error">${escapeHTML(error.message)}</span>`;

        resultsDiv.innerHTML = "";

    } finally {
        searchButton.disabled = false;
        searchButton.textContent = "Search City";
    }
}

document.getElementById("cityInput").addEventListener("keydown", event => {
    if (event.key === "Enter") {
        searchCity();
    }
});
