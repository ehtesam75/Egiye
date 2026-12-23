import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import './typography.css';
import './settings.css';

class AppErrorBoundary extends React.Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <main className="app-error-fallback" role="alert"><div><h1>Egiye ran into a problem.</h1><p>Refresh the page to try again. Changes that were still being saved may need to be submitted again.</p><button className="primary-button" onClick={() => window.location.reload()}>Refresh Egiye</button></div></main>;
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppErrorBoundary><App /></AppErrorBoundary>
  </React.StrictMode>,
);
