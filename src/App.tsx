import { useState, useEffect } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { Navbar } from './components/Navbar';
import { LandingPage } from './components/LandingPage';
import { Dashboard } from './components/Dashboard';
import { ProfileSection } from './components/ProfileSection';
import { AuthModal } from './components/AuthModal';
import { QuestionnaireModal } from './components/QuestionnaireModal';
import { Footer } from './components/Footer';
import { ChatBot } from './components/ChatBot';
import { SchemeDetailModal } from './components/SchemeDetailModal';
import { evaluateSchemeEligibility } from './utils/matchingEngine';
import type { CategoryType, UserProfile, Scheme } from './types';
import { authService, storageService } from './lib/supabase';

export function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [currentView, setCurrentView] = useState<'landing' | 'dashboard' | 'saved' | 'profile'>('landing');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup'>('signup');
  const [isQuestionnaireOpen, setIsQuestionnaireOpen] = useState(false);
  const [selectedBotScheme, setSelectedBotScheme] = useState<Scheme | null>(null);
  const [savedSchemeIds, setSavedSchemeIds] = useState<string[]>([]);

  // Initialize Lenis Smooth Scrolling across the entire website
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      touchMultiplier: 1.5,
      infinite: false,
    });

    (window as any).lenis = lenis;

    function raf(time: number) {
      lenis.raf(time);
      requestAnimationFrame(raf);
    }

    const rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
      (window as any).lenis = null;
    };
  }, []);

  // Sync scroll position on view change
  useEffect(() => {
    if ((window as any).lenis) {
      (window as any).lenis.scrollTo(0, { immediate: true });
      (window as any).lenis.resize();
    }
  }, [currentView]);

  // Restore authenticated Cognito session on mount
  useEffect(() => {
    authService.getSession().then((session) => {
      if (session.authenticated && session.user) {
        setCurrentUser(session.user);
        setSavedSchemeIds(session.savedSchemes || []);
        setCurrentView('dashboard');
      }
    });
  }, []);

  const handleToggleSaveBotScheme = (schemeId: string) => {
    if (!currentUser) return;
    const next = savedSchemeIds.includes(schemeId)
      ? savedSchemeIds.filter(id => id !== schemeId)
      : [...savedSchemeIds, schemeId];
    setSavedSchemeIds(next);
    storageService.saveSavedSchemes(currentUser.id, next);
  };

  const handleOpenAuth = (mode: 'login' | 'signup') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  const handleAuthSuccess = (
    user: UserProfile,
    shouldOpenQuestionnaire: boolean,
    savedIds?: string[]
  ) => {
    setCurrentUser(user);
    if (Array.isArray(savedIds)) {
      setSavedSchemeIds(savedIds);
    } else {
      storageService.getSavedSchemes(user.id).then(setSavedSchemeIds);
    }
    setIsAuthModalOpen(false);
    setCurrentView('dashboard');

    if (shouldOpenQuestionnaire) {
      setIsQuestionnaireOpen(true);
    }
  };

  const handleLogout = async () => {
    await authService.logout();
    setCurrentUser(null);
    setSavedSchemeIds([]);
    setCurrentView('landing');
  };

  const handleQuestionnaireCompleted = (updatedUser: UserProfile) => {
    setCurrentUser(updatedUser);
    storageService.saveUserProfile(updatedUser.id, updatedUser);
    setIsQuestionnaireOpen(false);
    setCurrentView('dashboard');
  };

  const handleExploreCategory = (category: CategoryType) => {
    if (currentUser) {
      const updated = {
        ...currentUser,
        selectedCategory: category,
        answers: {
          ...currentUser.answers,
          category,
        }
      };
      setCurrentUser(updated);
      storageService.saveUserProfile(currentUser.id, updated);
      setCurrentView('dashboard');
    } else {
      setAuthModalMode('signup');
      setIsAuthModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col selection:bg-brand-accent selection:text-white transition-colors duration-300">
      {/* Top Navigation */}
      <Navbar
        user={currentUser}
        onOpenAuth={handleOpenAuth}
        onOpenQuestionnaire={() => setCurrentView('profile')}
        onNavigate={(view) => setCurrentView(view)}
        onLogout={handleLogout}
        currentView={currentView}
        savedSchemesCount={savedSchemeIds.length}
      />

      {/* Main Content Area */}
      <main className="flex-1">
        {currentView === 'landing' || !currentUser ? (
          <LandingPage
            onOpenAuth={handleOpenAuth}
            onExploreCategory={handleExploreCategory}
          />
        ) : currentView === 'profile' ? (
          <ProfileSection
            user={currentUser}
            onUpdateUser={(updated) => setCurrentUser(updated)}
            onNavigate={(view) => setCurrentView(view)}
          />
        ) : (
          <Dashboard
            user={currentUser}
            initialTab={currentView === 'saved' ? 'saved' : 'matched'}
            onOpenQuestionnaire={() => setCurrentView('profile')}
            onUpdateUser={(updated) => setCurrentUser(updated)}
            onNavigate={(view) => setCurrentView(view)}
          />
        )}
      </main>

      {/* Footer */}
      <Footer />

      {/* Authentication Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />

      {/* Comprehensive 25+ Question Wizard */}
      {currentUser && (
        <QuestionnaireModal
          isOpen={isQuestionnaireOpen}
          user={currentUser}
          onClose={() => setIsQuestionnaireOpen(false)}
          onCompleted={handleQuestionnaireCompleted}
        />
      )}

      {/* Scheme Detail Modal for ChatBot */}
      {selectedBotScheme && (
        <SchemeDetailModal
          schemeMatch={evaluateSchemeEligibility(
            selectedBotScheme, 
            currentUser?.answers || {}, 
            currentUser?.selectedCategory || 'student'
          )}
          isSaved={savedSchemeIds.includes(selectedBotScheme.id)}
          onToggleSave={handleToggleSaveBotScheme}
          onClose={() => setSelectedBotScheme(null)}
          userEmail={currentUser?.email}
          userPhone={currentUser?.phone || (currentUser?.answers?.phone ? String(currentUser.answers.phone) : undefined)}
          userName={currentUser?.fullName}
        />
      )}

      {/* Unified AI ChatBot (Speak or Type • Powered by Gemini Flash-Lite) */}
      <ChatBot
        userProfile={currentUser}
        onSelectScheme={(scheme) => setSelectedBotScheme(scheme)}
      />
    </div>
  );
}

export default App;
