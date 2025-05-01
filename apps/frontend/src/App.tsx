import React from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes.tsx';

// For testing purposes, we'll support both floor plan and map editor functionality
function App() {
    return (
            <RouterProvider router={router} />
    );
}

export default App;
