import React from "react";
import {useState} from "react";
import Layout from "../components/Layout";
import { trpc } from "../database/trpc.ts";
import TransportRequestDisplay from "../components/allServiceRequests/TransportRequestDisplay.tsx";
import EquipmentRequestDisplay from "../components/allServiceRequests/EquipmentRequestDisplay.tsx"
import SecurityRequestDisplay from "../components/allServiceRequests/SecurityRequestDisplay.tsx"
import LanguageRequestDisplay from "../components/allServiceRequests/LanguageRequestDisplay.tsx"

export const RequestDashboard = () => {
    const [activeTab, setActiveTab] = useState('transport');

    // Use direct TRPC hooks for queries
    const transportRequests = trpc.service.getExternalTransportationRequests.useQuery();
    const securityRequests = trpc.service.getSecurityRequests.useQuery();
    const equipmentRequests = trpc.service.getEquipmentDeliveryRequests.useQuery();
    const languageRequests = trpc.service.getLanguageRequests.useQuery();

    const handleDeleteRequest = (id: number) => {
        console.log(`Request with ID ${id} deleted`);
    };

    return (
        <Layout>
        <div className="p-25 bg-[#f2f2f2]">
            <div className="mt-8">
                <br />
                <div>
                <TransportRequestDisplay />
                </div>
            </div>
        </div>
        </Layout>
    );
};

export default RequestDashboard;