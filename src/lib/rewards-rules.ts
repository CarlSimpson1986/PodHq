// Same rule as podhq-client's src/lib/rewards/visit-card.ts (Carl, 15
// December 2026): every 10 visits adds a free session credit. Kept out of
// the server-only data file so client components can import it.
export const VISITS_PER_REWARD = 10;
