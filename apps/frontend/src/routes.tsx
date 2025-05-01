import React from 'react';
import { createBrowserRouter } from 'react-router-dom';
import FloorPlan from './routes/floorPlan.tsx';
import LandingPage from "./routes/landingPage.tsx";
import MapEditor from "./routes/mapEditor.tsx";
import { AdminRoute } from './routes/ProtectedRoute.tsx';

// Temporarily simplified routes for testing
export const routes = [
    {
        path: '/FloorPlan',
        errorElement: <div />,
        element: <FloorPlan />,
    },
    {
        path: '/mapeditor',
        errorElement: <div />,
        element: <MapEditor />,
    },
    {
        path: '/',
        errorElement: <div />,
        element: <LandingPage />,
    }
];

export const router = createBrowserRouter(routes, {
    future: {
        v7_startTransition: true,
        v7_relativeSplatPath: true
    }
});
