import express from 'express';
import { HttpError } from './errors.js';

export function createApp(processor) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', ...processor.artifactInfo() });
  });

  app.post('/init', (req, res, next) => {
    try {
      const state = processor.init(req.body);
      res.status(200).json(state);
    } catch (error) {
      next(error);
    }
  });

  app.post('/step', (req, res, next) => {
    try {
      const step = processor.step(req.body);
      res.status(200).json(step);
    } catch (error) {
      next(error);
    }
  });

  app.post('/execute', (req, res, next) => {
    try {
      const state = processor.execute(req.body);
      res.status(200).json(state);
    } catch (error) {
      next(error);
    }
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: 'Invalid JSON body.' });
    }
    const status = error instanceof HttpError ? error.status : 500;
    const payload = {
      error: error.message || 'Internal server error.'
    };
    if (error.details) payload.details = error.details;
    return res.status(status).json(payload);
  });

  return app;
}
