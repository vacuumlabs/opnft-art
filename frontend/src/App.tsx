import { Routes, Route } from 'react-router-dom';
import { ClientLayout } from '@/components/ClientLayout';
import Home from './pages/Home';
import ExplorePage from './pages/ExplorePage';
import NftDetailPage from './pages/NftDetailPage';
import CollectionPage from './pages/CollectionPage';
import ProfilePage from './pages/ProfilePage';
import CreateCollectionPage from './pages/CreateCollectionPage';

export function App() {
    return (
        <ClientLayout>
            <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/explore" element={<ExplorePage />} />
                <Route path="/nfts/:contractAddress/:tokenId" element={<NftDetailPage />} />
                <Route path="/collection/:contractAddress" element={<CollectionPage />} />
                <Route path="/create" element={<CreateCollectionPage />} />
                <Route path="/profile/:walletAddress" element={<ProfilePage />} />
            </Routes>
        </ClientLayout>
    );
}
