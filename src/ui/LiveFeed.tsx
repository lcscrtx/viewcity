import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CATEGORY_META, liveEvents, type Poi } from '../data/mock';
import { LAYER_ICON } from './icons';

const SHOW_MS = 5_000;
const EVERY_MS = 12_000;

// Um aviso por vez, que entra e sai — em vez de uma lista fixa ocupando a tela.
export function LiveFeed({ onPick, paused }: { onPick(p: Poi): void; paused: boolean }) {
  const [idx, setIdx] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (paused) {
      setVisible(false);
      return;
    }
    let hide = 0;
    const show = () => {
      setIdx((i) => (i + 1) % liveEvents.length);
      setVisible(true);
      hide = window.setTimeout(() => setVisible(false), SHOW_MS);
    };
    const first = window.setTimeout(show, 3_000);
    const t = window.setInterval(show, EVERY_MS);
    return () => {
      clearTimeout(first);
      clearTimeout(hide);
      clearInterval(t);
    };
  }, [paused]);

  const p = liveEvents[idx];
  const Icon = LAYER_ICON[p.category];

  return (
    <AnimatePresence>
      {visible && (
        <motion.button
          key={p.id}
          className="toast"
          style={{ '--c': CATEGORY_META[p.category].color } as React.CSSProperties}
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          onClick={() => {
            setVisible(false);
            onPick(p);
          }}
        >
          <span className="live-dot" />
          <span className="toast-ic">
            <Icon size="1.1em" />
          </span>
          <span className="toast-txt">
            <b>{p.name}</b>
            <small>{p.status} · agora</small>
          </span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
