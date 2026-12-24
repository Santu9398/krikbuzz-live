import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { AuthProvider } from "./context/AuthContext";
import { MatchProvider } from "./context/MatchContext";
import { ToastProvider } from "./context/ToastContext";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { AskMatchPage } from "./pages/AskMatchPage";
import { ChatPage } from "./pages/ChatPage";
import { CommentaryPage } from "./pages/CommentaryPage";
import { HomePage } from "./pages/HomePage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { LiveMatchPage } from "./pages/LiveMatchPage";
import { LoginPage } from "./pages/LoginPage";
import { PredictionHistoryPage } from "./pages/PredictionHistoryPage";
import { PredictionsPage } from "./pages/PredictionsPage";
import { ProfilePage } from "./pages/ProfilePage";
import { RegisterPage } from "./pages/RegisterPage";
import { ScorecardPage } from "./pages/ScorecardPage";

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <MatchProvider matchId="demo">
            <Layout>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/matches/:id" element={<LiveMatchPage />} />
                <Route path="/live" element={<Navigate to="/matches/demo" replace />} />
                <Route path="/scorecard" element={<ScorecardPage />} />
                <Route path="/commentary" element={<CommentaryPage />} />
                <Route path="/predictions" element={<PredictionsPage />} />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route path="/chat" element={<ChatPage />} />
                <Route path="/ask" element={<AskMatchPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/history" element={<PredictionHistoryPage />} />
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          </MatchProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
