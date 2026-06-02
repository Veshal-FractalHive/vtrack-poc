import Agenda from 'agenda';

const agenda = new Agenda({
  db: { address: process.env.MONGO_URI as string, collection: 'agendaJobs' },
  processEvery: '30 seconds',
  maxConcurrency: 10,
  defaultLockLifetime: 15 * 60 * 1000,
  defaultConcurrency: 5,
  lockLimit: 0,
});

export default agenda;
