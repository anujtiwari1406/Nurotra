import React from 'react';
export default function WorkerCard({ title, description, status }) {
  return (
    <div className="glass-panel flex-col gap-4">
      <div className="flex-row justify-between items-start mb-4">
        <h3 className="text-xl">{title}</h3>
        <span className="status-badge">{status}</span>
      </div>
      <p className="text-gray-light text-sm">{description}</p>
    </div>
  );
}