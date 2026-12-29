import React from 'react';

export type WelcomeChoice = 'start_listening' | 'configure' | 'try_sample' | 'skip';

interface WelcomeModalProps {
  onChoose: (choice: WelcomeChoice) => void;
}

export const WelcomeModal: React.FC<WelcomeModalProps> = ({ onChoose }) => {
  return (
    <div className="vl-modal-backdrop" role="dialog" aria-modal="true" aria-label="Welcome to VerseListener">
      <div className="vl-welcome-modal">
        <div className="vl-welcome-hero">
          <div className="vl-welcome-art">
            <img src="/assets/worship.jpg" alt="" className="vl-welcome-art-bg" />
            <div className="vl-welcome-art-card">
              <img src="/assets/verseListener_banner.png" alt="VerseListener banner" />
            </div>
          </div>

          <div className="vl-welcome-copy">
            <img src="/assets/verseListener_logo.png" alt="VerseListener logo" className="vl-welcome-logo" />
            <h2 className="vl-welcome-title">Welcome to VerseListener</h2>
            <p className="vl-welcome-subtitle">Smart Scripture presentation assistant.</p>
            <p className="vl-welcome-body">
              VerseListener listens to your sermon in real time, identifies Bible verses as they&apos;re
              spoken, previews text from the bundled KJV canon, and prepares instant cues for your
              presentation team.
            </p>
          </div>
        </div>

        <div className="vl-welcome-cards">
          <div className="vl-welcome-card">
            <span className="vl-welcome-badge">Live Capture</span>
            <h3>Start Listening</h3>
            <p>
              Use your browser microphone with live waveform monitoring and real-time speech-to-text detection.
            </p>
            <button
              type="button"
              className="vl-btn vl-btn-primary"
              onClick={() => onChoose('start_listening')}
            >
              Start Listening
            </button>
          </div>

          <div className="vl-welcome-card">
            <span className="vl-welcome-badge">Quick Demo</span>
            <h3>Try Sample Sermon</h3>
            <p>
              Load a sample spoken sermon excerpt to test verse highlighting, queue previews, and context matching right away.
            </p>
            <button
              type="button"
              className="vl-btn"
              onClick={() => onChoose('try_sample')}
            >
              Try Sample
            </button>
          </div>

          <div className="vl-welcome-card">
            <span className="vl-welcome-badge">Customize</span>
            <h3>Configure Settings</h3>
            <p>
              Adjust recognition language, contextual matching window, preview card gradient colors, and theme.
            </p>
            <button
              type="button"
              className="vl-btn"
              onClick={() => onChoose('configure')}
            >
              Open Settings
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="vl-btn" onClick={() => onChoose('skip')}>
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
};
