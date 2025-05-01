import { useState, useEffect } from "react";
import { trpc } from '../database/trpc.ts';
import { pNodeDTO } from "../../../../share/types.ts";

const buildings = ["20 Patriot Place", "22 Patriot Place", "Chestnut Hill Medical Center", "Faulkner Hospital"];
const transport = ["Public Transport", "Walking", "Driving"];

// ✏️ Added type for form
type formType = {
    location: string;
    destination: string;
    transport: string;
    building: string;
};

// ✏️ Added props type to accept initialForm
type LocationRequestFormProps = {
    onSubmit: (form: formType) => void;
    initialForm?: formType;
};

// ✏️ Updated function to accept initialForm
export default function LocationRequestForm({ onSubmit, initialForm }: LocationRequestFormProps) {
    const [MGBHospitals, SetMGBHospitals] = useState([
        "Reception",
    ]);

    // ✏️ EDIT: Initialize form with initialForm if provided
    const [form, setForm] = useState<formType>(
        initialForm ?? {
            location: "",
            destination: "",
            transport: "Walking",
            building: "Chestnut Hill Medical Center",
        }
    );

    // Update to use direct trpc query hook
    const departmentsQuery = trpc.mapInfo.departments.useQuery(
        { buildingName: form.building },
        { enabled: !!form.building }
    );

    useEffect(() => {
        if (departmentsQuery.data) {
            const suites = departmentsQuery.data;
            console.log("Departments loaded:", suites);
            SetMGBHospitals(suites);
        }
    }, [form.building, departmentsQuery.status]);

    const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = event.target;
        setForm({ ...form, [name]: value });
    };

    const handleSubmit = (event: React.FormEvent) => {
        event.preventDefault();

        // Debug form values
        console.log("Form values at submission:", form);

        const requiredFields = ["location", "destination"];
        const missingFields = requiredFields.filter((field) => !form[field as keyof typeof form]);
        
        if (missingFields.length > 0) {
            console.error("Missing required fields:", missingFields);
            alert("Please fill all required fields: " + missingFields.join(", "));
            return;
        }

        // Geocode the location
        const geocoder = new google.maps.Geocoder();
        geocoder.geocode({ address: form.location }, (results, status) => {
            if (status === "OK" && results && results.length > 0) {
                const origin = results[0].geometry.location;
                console.log("%c GEOCODED LOCATION FROM FORM:", "color: blue; font-weight: bold", {
                    input: form.location,
                    result: results[0].formatted_address,
                    lat: results[0].geometry.location.lat(),
                    lng: results[0].geometry.location.lng(),
                });
                
                // Make sure we use the geocoded address in the form
                const formToSubmit = {
                    ...form,
                    location: results[0].formatted_address || form.location
                };
                
                onSubmit(formToSubmit);
                console.log("Form submitted successfully:", formToSubmit);
            } else {
                console.error("Geocode failed:", status);
                alert("Geocode was not successful for the following reason: " + status);
            }
        });
    };

    // Initialize Google Maps Autocomplete on the location input
    useEffect(() => {
        if (typeof google !== "undefined" && google.maps && google.maps.places) {
            const input = document.getElementById("location-input") as HTMLInputElement;
            if (input) {
                const autocomplete = new google.maps.places.Autocomplete(input, {
                    componentRestrictions: { country: "us" }
                });

                autocomplete.addListener("place_changed", () => {
                    const place = autocomplete.getPlace();
                    console.log("Place selected:", place);
                    
                    if (place && place.formatted_address) {
                        setForm(prevForm => {
                            const updatedForm = {
                            ...prevForm,
                                location: place.formatted_address
                            };
                            console.log("Form updated with place:", updatedForm);
                            return updatedForm;
                        });
                    }
                });
            }
        }
    }, []);

    return (
        <div className="max-w-md mx-auto bg-white shadow-md rounded-2xl">
            <div className="bg-gray-200 w-full p-4 rounded-t-2xl rounded-b-xl">
                <h2 className="text-xl font-semibold">Location Request</h2>
                <p>Select the starting address and destination.</p>
            </div>
            <form onSubmit={handleSubmit} className="space-y-6 p-4">
                {/* Standard location input */}
                <label className="p-2 text-gray-800">Enter your starting address:</label>
                <input
                    type="text"
                    id="location-input"
                    name="location"
                    value={form.location}
                    onChange={handleChange}
                    placeholder="Enter your location"
                    className="w-full border border-gray-300 rounded-xl p-2 focus:outline-none focus:ring-2 focus:ring-[#012D5A]"
                />
                <br />

                {/* Building select */}
                <label className="p-2 text-gray-800">Building:</label>
                <select
                    name="building"
                    value={form.building}
                    onChange={handleChange}
                    className="w-full border border-gray-300 rounded-xl p-1 focus:outline-none hover:bg-blue-100"
                >
                    <option value="">Select Building</option>
                    {buildings.map((building) => (
                        <option key={building} value={building}>
                            {building}
                        </option>
                    ))}
                </select>

                {/* Destination select */}
                <label className="p-2 text-gray-800">Destination:</label>
                <select
                    name="destination"
                    value={form.destination}
                    onChange={handleChange}
                    className="w-full border border-gray-300 rounded-xl p-1 focus:outline-none hover:bg-blue-100"
                >
                    <option value="">Select Destination</option>
                    {MGBHospitals.map((hospital) => (
                        <option key={hospital} value={hospital}>
                            {hospital}
                        </option>
                    ))}
                </select>

                {/* Transport select */}
                <label className="p-2 text-gray-800">Transport Type:</label>
                <select
                    name="transport"
                    value={form.transport}
                    onChange={handleChange}
                    className="w-full border border-gray-300 rounded-xl p-1 focus:outline-none hover:bg-blue-100"
                >
                    <option value="">Select Transport Type</option>
                    {transport.map((transportType) => (
                        <option key={transportType} value={transportType}>
                            {transportType}
                        </option>
                    ))}
                </select>
                <br />

                {/* Submit button */}
                <button
                    type="submit"
                    className="border border-3 border-[#012D5A] w-full btn btn-primary p-3 px-8 bg-[#012D5A] text-white rounded-xl hover:bg-white hover:text-[#012D5A]"
                >
                    Submit
                </button>
            </form>
        </div>
    );
}
