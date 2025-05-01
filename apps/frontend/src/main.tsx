import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import './styles.css';
import { TRPCProvider } from './database/TRPCProvider.tsx';
import { AuthProvider } from './Context/AuthContext.tsx';
import { ClerkProvider } from "@clerk/clerk-react";

const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

// Entry point where root component is rendered into the DOM
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
        <ClerkProvider publishableKey={clerkPublishableKey}>
        <AuthProvider>
                <TRPCProvider>
                <App />
            </TRPCProvider>
        </AuthProvider>
        </ClerkProvider>
    </React.StrictMode>
);
