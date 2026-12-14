import { Component, lazy, Suspense, type ReactNode } from 'react';
import { AuthModal } from './components/auth/AuthModal';
import { useAccount } from './hooks/useAccount';
import { useRoutePath } from './hooks/useRoutePath';
import { Home } from './network/Home';
import { Header, Footer } from './network/Shell';
import { Loading, Missing, ErrorBox } from './network/UI';
import type { Member } from './network/types';
import './styles/network.css';
import './styles/direction.css';

const Workspace = lazy(() => import('./life/Workspace'));
const Studio = lazy(() => import('./Studio'));
const Partners = lazy(() => import('./network/Partners'));
const Explore = lazy(() => import('./network/Explore'));
const Ecosystem = lazy(() => import('./network/Ecosystem'));
const Impact = lazy(() => import('./network/Impact'));
const Admin = lazy(() => import('./network/Admin'));
const Journey = lazy(() => import('./network/Journey'));
const Verify = lazy(() => import('./network/Verify'));
class PageBoundary extends Component<{ children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <div className="wrap page">
        <ErrorBox
          message="This page could not load. Check your connection and reload."
          retry={() => {
            location.reload();
          }}
        />
      </div>
    ) : (
      <>{this.props.children}</>
    );
  }
}
function Content({ member }: Readonly<{ member: Member }>) {
  const { route, slug } = useRoutePath();
  switch (route) {
    case '/':
      return <Home />;
    case '/studio':
      return <Studio key={member.user?.user_id} {...member} />;
    case '/partners':
      return <Partners />;
    case '/explore':
    case '/detail':
      return <Explore member={member} slug={slug} />;
    case '/impact':
      return <Impact />;
    case '/ecosystem':
      return <Ecosystem />;
    case '/account/applications':
      return <Journey {...member} />;
    case '/workspace':
      return <Workspace key={member.user?.user_id} {...member} />;
    case '/admin':
      return <Admin {...member} />;
    case '/verify':
      return <Verify />;
    default:
      return <Missing />;
  }
}
export function App() {
  const { member, logout, modal } = useAccount();
  return (
    <>
      <div className="public">
        <Header member={member} logout={logout} busy={modal.authBusy} />
        {modal.authError && !modal.isOpen && (
          <ErrorBox
            message={modal.authError}
            retry={() => {
              location.reload();
            }}
          />
        )}
        <main id="main-content" tabIndex={-1}>
          <PageBoundary>
            <Suspense
              fallback={
                <div className="wrap page">
                  <Loading />
                </div>
              }
            >
              <Content member={member} />
            </Suspense>
          </PageBoundary>
        </main>
        <Footer member={member} />
      </div>
      <AuthModal {...modal} />
    </>
  );
}
