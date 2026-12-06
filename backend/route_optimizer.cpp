
#include <iostream>
#include <vector>
#include <cmath>
#include <algorithm>
using namespace std;

const double PI = 3.14159265358979323846;
const double R = 6371.0;

struct Place {
    double lat;
    double lon;
};

double distanceCalc(Place a, Place b) {
    double dLat = (b.lat - a.lat) * PI / 180.0;
    double dLon = (b.lon - a.lon) * PI / 180.0;

    double x =
        sin(dLat / 2) * sin(dLat / 2) +
        cos(a.lat * PI / 180.0) *
        cos(b.lat * PI / 180.0) *
        sin(dLon / 2) * sin(dLon / 2);

    x = max(0.0, min(1.0, x));

    double c = 2 * atan2(sqrt(x), sqrt(1 - x));

    return R * c;
}

vector<int> greedyRoute(vector<Place>& places) {
    int n = places.size();

    vector<bool> visited(n, false);
    vector<int> order;

    if (n == 0) return order;

    int current = 0;
    order.push_back(current);
    visited[current] = true;

    while (order.size() < places.size()) {
        double minDist = 1e9;
        int nextIndex = -1;

        for (int i = 0; i < n; i++) {
            if (!visited[i]) {
                double d = distanceCalc(
                    places[current],
                    places[i]
                );

                if (d < minDist) {
                    minDist = d;
                    nextIndex = i;
                }
            }
        }

        if (nextIndex == -1) break;

        visited[nextIndex] = true;
        order.push_back(nextIndex);
        current = nextIndex;
    }

    return order;
}

int main() {
    int n;
    cin >> n;

    if (!cin || n <= 0) return 0;

    vector<Place> places(n);

    for (int i = 0; i < n; i++) {
        cin >> places[i].lat >> places[i].lon;
    }

    vector<int> route = greedyRoute(places);

    for (int i : route) {
        cout << i << " ";
    }

    return 0;
}
