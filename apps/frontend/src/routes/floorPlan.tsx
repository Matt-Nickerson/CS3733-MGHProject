import React, { useRef, useEffect, useState, SetStateAction } from 'react';
import Layout from "../components/Layout";
import {useMutation, useQuery} from '@tanstack/react-query';
import { trpc } from '../database/trpc.ts';
import { queryClient } from '../database/trpc.ts';
import LocationRequestForm from '../components/locationRequestForm.tsx';
import { overlays } from "@/constants.tsx";
import InstructionsBox from "@/components/InstructionsBox";
import {DirectionsButton} from "@/components/DirectionsButton.tsx";
import { Button } from "@/components/ui/button";
import { useLocation } from "react-router-dom";

import {pNodeDTO} from "../../../../share/types.ts";

type formType = {
    location: string;
    destination: string;
    transport: string;
    building: string;
};

// Function to convert building name to ID
const getBuildingIdFromName = (buildingName: string): number => {
  switch (buildingName) {
    case "Chestnut Hill Medical Center":
      return 1;
    case "20 Patriot Place":
      return 2;
    case "22 Patriot Place":
      return 3;
    case "Faulkner Hospital":
      return 4;
    default:
      return 1; // Default to first building
  }
};

// Helper function to check if coordinates are valid
const validateCoordinates = (coord: { lat: number, lng: number }): { lat: number, lng: number } => {
    // Check if coordinates are in valid ranges
    const validLat = Math.abs(coord.lat) <= 90;
    const validLng = Math.abs(coord.lng) <= 180;
    
    // Valid case: both coordinates are within expected ranges
    if (validLat && validLng) {
        return coord;
    }
    
    console.warn("Invalid coordinates detected:", coord);
    
    // If latitude is out of range but longitude looks like a valid latitude
    if (!validLat && Math.abs(coord.lng) <= 90) {
        console.log("Coordinates appear to be swapped, fixing...", {
            before: coord,
            after: { lat: coord.lng, lng: coord.lat }
        });
        return { lat: coord.lng, lng: coord.lat };
    }
    
    // If longitude is out of range but latitude looks like a valid longitude
    if (!validLng && Math.abs(coord.lat) <= 180) {
        console.log("Longitude is out of range but latitude might be a valid longitude, fixing...", {
            before: coord,
            after: { lat: coord.lng, lng: coord.lat }
        });
        return { lat: coord.lng, lng: coord.lat };
    }
    
    // In case both are invalid but we can make a best guess
    console.warn("Both coordinates appear invalid, attempting best guess fix...");
    return { lat: Math.min(90, Math.abs(coord.lng)), lng: Math.min(180, Math.abs(coord.lat)) };
};

const FloorPlan = () => {
    const location = useLocation();
    const passedState = location.state as { building?: string; destination?: string };

    const [eta, setEta] = useState<string | undefined>(undefined);
    //const [form, setForm] = useState<formType | null>(null);

    const [form, setForm] = useState<formType>({
        building: passedState?.building || "",
        destination: passedState?.destination || "",
        location: "",
        transport: "Driving", // Default transport mode
    });

    // Add this debugging code here
    useEffect(() => {
        console.log("Current form state:", form);
    }, [form]);

    const mapRef = useRef<HTMLDivElement | null>(null);
    const mapInstance = useRef<google.maps.Map>();
    const directionsRenderer = useRef<google.maps.DirectionsRenderer>();
    const [imageIndex, setImageIndex] = useState(0);
    const overlaysRef = useRef<google.maps.GroundOverlay[]>([]);
    const polylineRef = useRef<google.maps.Polyline[]>([]);
    const [endMapsLocation, setEndMapsLocation] = useState([
        {lat : 0.00 , lng : 0.00}
    ]);
    const [pathCoords, setPathCoords] = useState([
        { latitude: .00, longitude: .00, floor: 1 },
    ]);
    const [parkingPathCoords, setParkingPathCoords] = useState([
        { latitude: .00, longitude: .00, floor: 1 },
    ]);
    const [infoWindow, setInfoWindow] = useState<google.maps.InfoWindow | null>(null);
    const [markerLibrary, setMarkerLibrary] = useState<{
        AdvancedMarkerElement?: typeof google.maps.marker.AdvancedMarkerElement,
        PinElement?: typeof google.maps.marker.PinElement
    }>({});
    const [driving, setDriving] = useState<boolean>(true);
    const [instructions, setInstructions] = useState<string[]>([]);
    const [mode, setMode] = useState<"DFS" | "BFS">("DFS");
    const toggleMode = () => {
        setMode((prev) => (prev === "DFS" ? "BFS" : "DFS"));
    };
    const [centerMode, setCenterMode] = useState<"Building" | "Path">("Building");
    const toggleCenterMode = () => {
        setCenterMode((prev) => (prev === "Building" ? "Path" : "Building"));
    };
    const [pathCenter, setPathCenter] = useState<google.maps.LatLngLiteral | null>(null);
    const [dropOffCoordinates, setDropOffCoordinates] = useState<{lat: number, lng: number} | null>(null);

    // Building centers - moved before being used
    const buildingCenters: Record<string, google.maps.LatLngLiteral> = {
        "20 Patriot Place": { lat: 42.09333, lng: -71.26546 },
        "22 Patriot Place": { lat: 42.09333, lng: -71.26546 },
        "Faulkner Hospital": { lat: 42.30163258195755, lng: -71.12812875693645 },
        "Chestnut Hill Medical Center": { lat: 42.3262, lng: -71.1497 },
        "Default": { lat: 42.3262, lng: -71.1497 }
    };

    useEffect(() => {
        const loadGoogleLibraries = async () => {
            try {
            const { InfoWindow } = await google.maps.importLibrary("maps") as google.maps.MapsLibrary;
            const { AdvancedMarkerElement, PinElement } = await google.maps.importLibrary("marker") as google.maps.MarkerLibrary;

            setInfoWindow(new InfoWindow());
                setMarkerLibrary({
                    AdvancedMarkerElement,
                    PinElement
                });
            } catch (error) {
                console.error("Error loading Google Maps libraries:", error);
            }
        };

        loadGoogleLibraries();
    }, []);



    useEffect(() => {
        if (mapRef.current && !mapInstance.current) {
            const map = new google.maps.Map(mapRef.current, {
                zoom: 18,
                center: { lat: 42.09333, lng: -71.26546 },
                disableDefaultUI: true,
                mapId: '57f41020f9b31f57',
            });

            mapInstance.current = map;

            directionsRenderer.current = new google.maps.DirectionsRenderer({
                suppressMarkers: true,
            });
            directionsRenderer.current.setMap(map);
        }
    }, []);

    useEffect(() => {
        // Clear any existing polylines
        if (polylineRef.current.length > 0) {
            polylineRef.current.forEach(polyline => {
                if (polyline) polyline.setMap(null);
            });
            polylineRef.current = [];
        }

        if (!mapInstance.current || !markerLibrary.AdvancedMarkerElement || !markerLibrary.PinElement) return;

        const { AdvancedMarkerElement, PinElement } = markerLibrary;
        
        // Create markers for key points if AdvancedMarker is available
        const markers = [];

        // Drop-off marker
        if (dropOffCoordinates) {
            const dropOffPin = new PinElement({
                background: "#1E88E5",
                borderColor: "#0D47A1",
                glyphColor: "white",
                scale: 1.2
            });

            const dropOffMarker = new AdvancedMarkerElement({
                map: mapInstance.current,
                position: { lat: dropOffCoordinates.lat, lng: dropOffCoordinates.lng },
                title: "Drop-off Location",
                content: dropOffPin.element,
            });
            
            if (infoWindow) {
                dropOffMarker.addEventListener("gmp-click", () => {
                    infoWindow.setContent("<div><strong>Drop-off Point</strong><br>Starting point for navigation</div>");
                    infoWindow.open(mapInstance.current, dropOffMarker);
                });
            }
            
            markers.push(dropOffMarker);
        }

        console.log("%c CURRENT PATHS TO DRAW:", "background: #222; color: #bada55", {
            driving,
            pathCoords: pathCoords.length,
            currentFloor: imageIndex + 1
        });

        // Draw the department path
        let pathOnCurrentFloor = pathCoords
            .filter(node => node.floor === imageIndex + 1)
            .map(node => ({
                lat: node.latitude,
                lng: node.longitude
            }));
        
        // Add drop-off point if available and first node is on current floor
        if (pathOnCurrentFloor.length > 0 && dropOffCoordinates) {
            const firstPathNodeFloor = pathCoords.length > 0 ? pathCoords[0].floor : imageIndex + 1;
            
            // Only add the drop-off point if it's on the same floor
            if (firstPathNodeFloor === imageIndex + 1) {
                pathOnCurrentFloor.unshift({
                    lat: dropOffCoordinates.lat,
                    lng: dropOffCoordinates.lng
                });
            }
        }
        
        pathOnCurrentFloor = pathOnCurrentFloor.map(coord => validateCoordinates(coord));

        // Draw the path
        if (pathOnCurrentFloor.length >= 2) {
            console.log("%c DRAWING PATH:", "color: blue", pathOnCurrentFloor);
        const polyline = new google.maps.Polyline({
                path: pathOnCurrentFloor,
            geodesic: true,
                strokeColor: "#00d9ff", // Blue
            strokeOpacity: 1.0,
                strokeWeight: 5,
                zIndex: 1000
        });

        polyline.setMap(mapInstance.current);
            polylineRef.current.push(polyline);
        }

        // Cleanup function to remove markers when component unmounts or effect reruns
        return () => {
            markers.forEach(marker => {
                if (marker) marker.map = null;
            });
        };
    }, [pathCoords, parkingPathCoords, mapInstance.current, imageIndex, dropOffCoordinates, markerLibrary, infoWindow, driving]);

    // Add effect to clear paths when driving mode changes
    useEffect(() => {
        if (polylineRef.current.length > 0) {
            polylineRef.current.forEach(polyline => {
                if (polyline) polyline.setMap(null);
            });
            polylineRef.current = [];
        }
    }, [driving]);

    // Add effect to clear paths when floor changes
    useEffect(() => {
        if (polylineRef.current.length > 0) {
            polylineRef.current.forEach(polyline => {
                if (polyline) polyline.setMap(null);
            });
            polylineRef.current = [];
        }
    }, [imageIndex]);

    useEffect(() => {
        if (!mapInstance.current) return;

        overlaysRef.current.forEach(o => o.setMap(null));
        overlaysRef.current = [];

        overlays[imageIndex].forEach((overlayData) => {
            const overlay = new google.maps.GroundOverlay(
                overlayData.imageUrl,
                new google.maps.LatLngBounds(
                    { lat: overlayData.bounds.south, lng: overlayData.bounds.west },
                    { lat: overlayData.bounds.north, lng: overlayData.bounds.east }
                )
            );
            overlay.setMap(mapInstance.current);
            overlaysRef.current.push(overlay);
        });
    }, [imageIndex]);




    const search = trpc.search.getPath.useQuery({
        buildingId: getBuildingIdFromName(form?.building ?? ""),
        endDeptName: form?.destination ?? "",
        // Use the drop-off coordinates from Google Maps if available, otherwise use building center
        dropOffLatitude: dropOffCoordinates?.lat ?? 
            buildingCenters[form?.building ?? "Default"]?.lat ?? 42.3262,
        dropOffLongitude: dropOffCoordinates?.lng ?? 
            buildingCenters[form?.building ?? "Default"]?.lng ?? -71.1497,
        driving: driving
    }, {
        enabled: !!dropOffCoordinates || (!!form?.building && !!form?.destination)
    });

    // Log the coordinates being sent to search.ts
    useEffect(() => {
        console.log("%c DROP-OFF COORDINATES SENT TO BACKEND:", "color: green; font-weight: bold", {
            dropOffLatitude: dropOffCoordinates?.lat ?? 
                buildingCenters[form?.building ?? "Default"]?.lat ?? 42.3262,
            dropOffLongitude: dropOffCoordinates?.lng ?? 
                buildingCenters[form?.building ?? "Default"]?.lng ?? -71.1497,
            building: form?.building,
            buildingId: getBuildingIdFromName(form?.building ?? ""),
            destination: form?.destination,
            driving: driving
        });
    }, [dropOffCoordinates, form?.building, form?.destination, driving]);

    useEffect(() => {
        if (search.data) {
            // Add debugging logs
            console.log("%c PATH DATA FROM BACKEND:", "color: red; font-weight: bold", {
                toParking: search.data.path.toParking,
                toDepartment: search.data.path.toDepartment,
                drivingMode: driving
            });
            
            // Get the two path arrays
            const toParkingNodes = search.data.path.toParking || [];
            const toDepartmentNodes = search.data.path.toDepartment || [];
            
            // Always clear parking path - we only show blue path for all modes
            setParkingPathCoords([]);
            
            // Process main path (entrance to destination)
            if (toDepartmentNodes.length > 0) {
                const formattedDeptCoords = toDepartmentNodes.map(node => ({
                    latitude: Math.abs(node.latitude) > 90 ? node.longitude : node.latitude,
                    longitude: Math.abs(node.latitude) > 90 ? node.latitude : node.longitude,
                floor: node.floor,
                    id: node.id,
                    description: node.description
                }));
                
                console.log("%c FORMATTED DEPT COORDS:", "color: blue; font-weight: bold", formattedDeptCoords);
                setPathCoords(formattedDeptCoords);
            }

            // Set instructions if available
            if (search.data.directions && search.data.directions.length > 0) {
                setInstructions(search.data.directions);
            }
        }
    }, [search.status, search.data, dropOffCoordinates, driving]);


    useEffect(() => {
        if (!form) return;

        let travelMode = google.maps.TravelMode.DRIVING;
        switch (form.transport) {
            case "Public Transport": 
                travelMode = google.maps.TravelMode.TRANSIT;
                setDriving(false);
                break;
            case "Walking": 
                travelMode = google.maps.TravelMode.WALKING;
                setDriving(false);
            break;
            default:
                // Default to driving for other options
                setDriving(true);
            break;
        }

        if (form.location && mapInstance.current && directionsRenderer.current) {
            queryClient.invalidateQueries();

            const directionsService = new google.maps.DirectionsService();
            let address = {lat: 42.3262940433051, lng: -71.1495987024141};
            if(form.building ==  "20 Patriot Place"){
                address = {lat: 42.09263772658629, lng: -71.26603830263363};
            }else if(form.building ==  "22 Patriot Place"){
                address = {lat: 42.09251994541246, lng: -71.26653442087988};
            }else if(form.building ==  "Faulkner Hospital"){
                address = {lat: 42.30118405913063, lng: -71.12763594431938};
            }
            directionsService.route(
                {
                    origin: form.location,
                    destination: address,
                    travelMode: travelMode,
                },
                (result, status) => {
                    if (status === 'OK' && result?.routes?.length > 0) {
                        directionsRenderer.current.setDirections(result);
                        const leg = result.routes[0].legs[0];
                        const Mapsinstructions = leg.steps.map(step => step.instructions);
                        setInstructions(Mapsinstructions);
                        setEndMapsLocation(leg.end_location);

                        const route = result.routes[0];
                        const bounds = new google.maps.LatLngBounds();

                        route.legs.forEach(leg => {
                            bounds.extend(leg.start_location);
                            bounds.extend(leg.end_location);
                        });

                        const center = bounds.getCenter(); // This is a LatLng object

                        const pathCenter: google.maps.LatLngLiteral = {
                            lat: center.lat(),
                            lng: center.lng(),
                        };
                        setPathCenter(pathCenter);


                        const durationText = leg?.duration?.text;
                        setEta(durationText);

                        // Store the end location coordinates
                        setDropOffCoordinates({
                            lat: leg.end_location.lat(),
                            lng: leg.end_location.lng()
                        });
                        
                        // Log the drop-off coordinates from directions
                        console.log("%c DROP-OFF COORDINATES FROM DIRECTIONS:", "color: purple; font-weight: bold", {
                            lat: leg.end_location.lat(),
                            lng: leg.end_location.lng(),
                            address: leg.end_address
                        });
                    } else {
                        console.warn("Directions failed:", status, result);
                    }
                }
            );
        }
    }, [form]);

    useEffect(() => {
        const building = form?.building ?? "Default";
        const buildingCenter = buildingCenters[building] ?? buildingCenters["Default"];

        const targetCenter = centerMode === "Building"
            ? buildingCenter
            : pathCenter ?? buildingCenter;


        mapInstance.current?.setCenter(targetCenter);

        if (centerMode === "Building") {
            mapInstance.current?.setZoom(18); // zoom in when showing the building
        }else{
            mapInstance.current?.setZoom(10);
        }
    }, [centerMode, form?.building, pathCenter]);

    const handleImageSwitch = () => {
        setImageIndex((prevIndex) => (prevIndex + 1) % overlays.length);
    };

    // Function to check if there's parking on the current floor
    const isParkingOnCurrentFloor = () => {
        if (!parkingPathCoords || parkingPathCoords.length === 0) return false;
        return parkingPathCoords.some(node => node.floor === imageIndex + 1);
    };

    useEffect(() => {
        if (dropOffCoordinates) {
            queryClient.invalidateQueries({
                queryKey: [['search', 'getPath']]
            });
        }
    }, [dropOffCoordinates]);

    return (
        <Layout>
        <div id="floorplan" className="min-h-screen bg-gray-100 flex flex-col pt-14">

            {/* Main content fills screen excluding navbar/footer */}
            <div className="relative flex-1">
                {/* Google Map full size */}
                <div
                    id="google-map-container"
                    className="absolute inset-0 z-0"
                    ref={mapRef}
                    style={{ width: '100%', height: '100%' }}
                />
                <div className="absolute top-5 right-4 z-10 bg-white p-4 rounded-lg shadow-md w-80 h-64">
                    <InstructionsBox instructions={instructions} />

                </div>
                <div className="absolute top-55 right-9 z-10 p-4 rounded-lg shadow-md w-80 h-64">
                    <DirectionsButton directions={instructions} />
                </div>

                {/* Overlay UI elements */}
                <div className="absolute top-4 left-4 z-10 bg-white p-4 rounded-lg shadow-md w-80">
                    <LocationRequestForm onSubmit={(form) => setForm(form)} initialForm={form} />

                </div>

                <div className="absolute top-45 right-14 z-10 grid grid-cols-1 md:grid-cols-3 gap-1 mx-auto pt-28">
                    <Button
                        onClick={handleImageSwitch}
                        className={`rounded-lg text-white hover:text-[#012D5A] hover:bg-white
                            hover:outline hover:outline-2 hover:outline-[#F6BD38] hover:outline-solid
                            ${isParkingOnCurrentFloor() ? 'bg-[#FFA500]' : 'bg-[#012D5A]'}`}
                    >
                        Floor: {imageIndex + 1} {isParkingOnCurrentFloor() && '🅿️'}
                    </Button>
                    <Button
                        onClick={toggleMode}
                        className="bg-[#012D5A] rounded-lg text-white hover:text-[#012D5A] hover:bg-white
                    hover:outline    hover:outline-2 hover:outline-[#F6BD38] hover:outline-solid"
                    >
                        {mode}
                    </Button>
                    <Button
                        onClick={toggleCenterMode}
                        className="bg-[#012D5A] rounded-lg text-white hover:text-[#012D5A] hover:bg-white
                    hover:outline    hover:outline-2 hover:outline-[#F6BD38] hover:outline-solid"
                    >
                        {centerMode}
                    </Button>
                </div>

            </div>
        </div>
        </Layout>
    );
};

export default FloorPlan;
