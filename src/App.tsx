import { ThemeProvider } from './contexts/ThemeContext';
import { I18nProvider } from './contexts/I18nContext';
import { ToastProvider } from './contexts/ToastContext';
import { RouterProvider, useRouter } from './contexts/RouterContext';
import { Layout } from './components/Layout';
import { AdminLoginView } from './views/AdminLoginView';
import { AdminDashboardView } from './views/AdminDashboardView';
import { QuizEditorView } from './views/QuizEditorView';
import { DashboardView } from './views/DashboardView';
import { LibraryView } from './views/LibraryView';
import { StudyView } from './views/StudyView';
import { StudyRunnerView } from './views/StudyRunnerView';
import { FlashcardView } from './views/FlashcardView';
import { SettingsView } from './views/SettingsView';
import { TrashView } from './views/TrashView';
import { TranslatorView } from './views/TranslatorView';

import { LoginView } from './views/LoginView';
import { AdminUsersView } from './views/AdminUsersView';
import { db } from './lib/db';
import { useEffect, useState } from 'react';

const AppContent = () => {
  const { currentView, navigate } = useRouter();
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [isDataLoading, setIsDataLoading] = useState(true);

  useEffect(() => {
    // Check for default data
    const initData = async () => {
      await db.checkAndLoadDefaultData();
      setIsDataLoading(false);
    };
    initData();
  }, []);

  useEffect(() => {
    const checkAuth = async () => {
      const user = db.getCurrentUser();
      // '' = no session at all → redirect to login
      // 'Guest' = intentional guest session → allow through
      // anything else = logged in user → allow through
      if (!user && currentView !== 'login') {
        navigate('login');
      } else if (user) {
        db.recordActivity();
      }
      setIsAuthChecking(false);
    };
    checkAuth();
  }, [currentView]);

  // However, simple check:
  if (isAuthChecking || isDataLoading) return <div className="h-screen flex items-center justify-center bg-dark-950 text-white">Loading...</div>;

  if (currentView === 'login') return <LoginView />;

  const renderView = () => {
    switch (currentView) {
      case 'dashboard': return <DashboardView />;
      case 'library': return <LibraryView />;
      case 'practice': return <StudyRunnerView />; // The actual quiz runner

      case 'study': return <StudyView />;          // The new Study sets view
      case 'translator': return <TranslatorView />;
      case 'flashcards': return <FlashcardView />;
      case 'adminLogin': return <AdminLoginView />;
      case 'adminDashboard': return <AdminDashboardView />;
      case 'adminUsers': return <AdminUsersView />;
      case 'quizEditor': return <QuizEditorView />;
      case 'settings': return <SettingsView />;
      case 'trash': return <TrashView />;
      default: return <DashboardView />;
    }
  };

  return (
    <Layout>
      {renderView()}
    </Layout>
  );
};


function App() {
  return (
    <I18nProvider>
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AppContent />
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}

export default App;
