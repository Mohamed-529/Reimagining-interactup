import { useEffect } from 'react';

const routes = {
  '/': [
    'Where potential meets opportunity',
    'Explore student communities, competitions, leadership programmes and industry projects.',
  ],
  '/explore': ['Explore opportunities', 'Search by goal or audience and check programme eligibility.'],
  '/partners': ['Collaboration Studio', 'Propose a project, workshop or campus partnership with InteractUp.'],
  '/impact': ['Community & impact', 'Discover how students learn together and contribute to field projects.'],
  '/ecosystem': [
    'The Living Network',
    'Navigate the relationships between interests, initiatives and opportunities.',
  ],
  '/studio': ['Speaking Studio', 'Practise a pitch, join a circle or share a Growth Passport.'],
  '/verify': ['Credential verification', 'Check the signature and revocation status of a Growth Passport.'],
  '/account/applications': ['My Journey', 'Track the status of your applications and expressions of interest.'],
  '/workspace': ['Workspace', 'Programme delivery, participation and partner updates.'],
  '/admin': [
    'Administrative workspace',
    'Manage listings and review incoming applications and collaboration briefs.',
  ],
  '/404': ['Page not found', 'Return to the directory to find an opportunity.'],
  '/detail': ['Opportunity details', 'Check eligibility, location, and how to participate.'],
} as const;

export function metadata(title: string, description: string) {
  document.title = title + ' · InteractUp';
  document.querySelector('meta[name=description]')?.setAttribute('content', description);
}

// Native document links keep browser history, modifier keys and fragment behavior intact.
export function useRoutePath() {
  const pathname = location.pathname;
  let end = pathname.length;
  while (end > 1 && pathname[end - 1] === '/') end--;
  const path = pathname.slice(0, end) || '/';
  const slug = /^\/explore\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path)?.[1];
  const page = Object.hasOwn(routes, path) && path !== '/detail' ? (path as keyof typeof routes) : '/404';
  const route = slug ? '/detail' : page;
  useEffect(() => {
    const [title, description] = routes[route];
    metadata(title, description);
  }, [route]);
  return { route, slug };
}
