// The site's connections to outside services. Empty means "not connected": the site still works.
// See CONNECT.md for what each one needs.
export const CONFIG = {
  siteUrl: '',            // e.g. 'https://openelo.com', for share links and the sitemap
  contactEmail: '',       // shown on About and Privacy; empty keeps the placeholder
  waitlistUrl: '',        // a form endpoint that accepts POST JSON { email, country, page } (Formspree, Supabase function, Buttondown…)
  // Backend services (empty: not connected). With ratingsApi every rating comes from rating-service; with
  // marketApi the play account, orders and trades run on market-service (services/*/README.md).
  ratingsApi: '/ratings',  // same origin: CloudFront forwards /ratings/* to rating-service on the EC2 box (use 'http://localhost:8082' in development)
  marketApi: '/api',      // same origin: CloudFront forwards /api/* to market-service on the EC2 box (play money; use 'http://localhost:8080' in development)
  analytics: {
    plausibleDomain: '',  // Plausible: the site's domain as registered there; loads their script, no cookies
  },
  // Written by the build, not by hand. A production build sets production: true, which turns the mock-data fallback OFF.
  production: false,
  staticPages: false,     // true when the build wrote player-<id>.html and club-<id>.html
};
