export default function ChallengesLoading() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="h-6 w-40 animate-pulse rounded bg-card" />
      <div className="mt-2 h-4 w-80 animate-pulse rounded bg-card" />
      <div className="mt-6 space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse card-glass" />
        ))}
      </div>
    </main>
  );
}
