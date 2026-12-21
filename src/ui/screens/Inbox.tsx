import { useEffect } from "react";
import { useGame } from "../App.js";
import { date } from "../format.js";

const ICON = { info: "ℹ️", trade: "🔁", signing: "✍️", draft: "🎓", injury: "🩹", result: "🏀", contract: "📄" };

export function Inbox() {
  const { game, update, go } = useGame();
  const msgs = [...game.inbox].reverse();
  useEffect(() => {
    const unread = game.inbox.filter((m) => !m.read);
    if (unread.length) {
      const t = window.setTimeout(() => {
        for (const m of unread) m.read = true;
        update();
      }, 1500);
      return () => window.clearTimeout(t);
    }
  }, [game, update]);
  return (
    <ul className="list">
      {msgs.map((m) => (
        <li key={m.id} className={`card message${m.read ? "" : " unread"}`} onClick={() => m.tradeOfferId && go({ name: "market", tab: "ofertas" })}>
          <div className="row-between">
            <strong>{ICON[m.kind]} {m.title}</strong>
            <small className="muted">{date(m.date)}</small>
          </div>
          <p>{m.body}</p>
        </li>
      ))}
    </ul>
  );
}
