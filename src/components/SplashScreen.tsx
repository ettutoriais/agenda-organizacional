import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays } from 'lucide-react';
import { APP_NAME } from '../types';

type SplashScreenProps = {
  visible: boolean;
};

/**
 * Tela de abertura rápida Liquid Glass — SEMPRE em tema escuro (100% das vezes).
 */
export function SplashScreen({ visible }: SplashScreenProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="splash-screen"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          aria-hidden="true"
        >
          <div className="splash-orb splash-orb-1" />
          <div className="splash-orb splash-orb-2" />
          <motion.div
            className="splash-card"
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="splash-icon-ring">
              <div className="splash-icon">
                <span className="splash-sweep" />
                <CalendarDays size={32} strokeWidth={2.2} color="#FFFFFF" />
              </div>
            </div>
            <h1>{APP_NAME}</h1>
            <p>by: ET Tutoriais</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
