import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Clock } from 'lucide-react';

const TimeIsGoingTimer = ({ deadline }) => {
  const [timeLeft, setTimeLeft] = useState('');
  const [status, setStatus] = useState('normal'); // normal, warning, critical, expired

  useEffect(() => {
    if (!deadline) return;

    const target = new Date(deadline).getTime();

    const updateTimer = () => {
      const now = new Date().getTime();
      const distance = target - now;

      if (distance < 0) {
        setTimeLeft('DEADLINE EXPIRED');
        setStatus('expired');
        return;
      }

      // Calculate time
      const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((distance % (1000 * 60)) / 1000);

      // Determine status
      const totalMinutes = distance / (1000 * 60);
      if (totalMinutes <= 15) {
        setStatus('critical');
      } else if (totalMinutes <= 60) {
        setStatus('warning');
      } else {
        setStatus('normal');
      }

      setTimeLeft(`${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`);
    };

    updateTimer(); // Initial call
    const timerId = setInterval(updateTimer, 1000);

    return () => clearInterval(timerId);
  }, [deadline]);

  // Styling logic based on status
  let color = '#10e3b2'; // Green
  let shadow = '0 0 10px rgba(16, 227, 178, 0.5)';
  let bg = 'rgba(16, 227, 178, 0.1)';

  if (status === 'warning') {
    color = '#f59e0b'; // Amber
    shadow = '0 0 15px rgba(245, 158, 11, 0.6)';
    bg = 'rgba(245, 158, 11, 0.1)';
  } else if (status === 'critical' || status === 'expired') {
    color = '#ef4444'; // Red
    shadow = '0 0 20px rgba(239, 68, 68, 0.8)';
    bg = 'rgba(239, 68, 68, 0.15)';
  }

  return (
    <motion.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 200, damping: 10 }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 14px',
        borderRadius: '20px',
        background: bg,
        border: `1px solid ${color}`,
        boxShadow: shadow,
        margin: '8px 0'
      }}
    >
      <motion.div
        animate={status === 'critical' ? { opacity: [1, 0.2, 1] } : {}}
        transition={{ repeat: Infinity, duration: 1 }}
      >
        <Clock size={16} color={color} />
      </motion.div>
      <span style={{
        fontFamily: 'monospace',
        fontWeight: 'bold',
        fontSize: '1.1rem',
        color: color,
        letterSpacing: '2px'
      }}>
        {timeLeft}
      </span>
    </motion.div>
  );
};

export default TimeIsGoingTimer;
