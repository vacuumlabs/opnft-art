import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import { App } from './App';
import './globals.css';

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string);

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <ConvexProvider client={convex}>
            <HashRouter>
                <App />
            </HashRouter>
        </ConvexProvider>
    </StrictMode>,
);
