import Link from "next/link";

export default function HomePage() {
  return (
    <main className="shell">
      <section className="hero">
        <p className="kicker">HTSyndicate · C3 Certainty Selling</p>
        <h1>Audit the call. Then spar until the close is earned.</h1>
        <p className="lede">
          A private room for coaches, consultants, and agency owners who want Suraj More’s standard on every conversation. Paste a real call, or enter the sparring room and face a prospect who only says yes when certainty is built.
        </p>
        <div className="row" style={{ marginTop: 24 }}>
          <Link className="gold" href="/audit">
            Audit Call
          </Link>
          <Link className="ghost" href="/spar">
            Enter Sparring Room
          </Link>
        </div>
      </section>

      <section className="grid-3" style={{ paddingBottom: 40 }}>
        <article className="card stack">
          <p className="kicker">Module 01</p>
          <h2>Call Audit</h2>
          <p>Certainty score, prospect type, quoted leaks, and the exact line Suraj would have used instead.</p>
          <Link className="gold" href="/audit">
            Apply the audit
          </Link>
        </article>
        <article className="card stack">
          <p className="kicker">Module 02</p>
          <h2>Live Mock Call</h2>
          <p>Voice or text. Six Indian high-ticket prospects. Warm-up, real world, or boss mode. Debrief the second the call ends.</p>
          <Link className="gold" href="/spar">
            Enter Sparring Room
          </Link>
        </article>
        <article className="card stack">
          <p className="kicker">Module 03</p>
          <h2>Progress</h2>
          <p>Every audit and mock call stays on record, with recurring blind spots and action steps you can close.</p>
          <Link className="ghost" href="/history">
            Review progress
          </Link>
        </article>
      </section>
    </main>
  );
}
