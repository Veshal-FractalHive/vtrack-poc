import agenda from '../../../agenda/index.js';

export const defineNewSchedule = ({
  modelName,
  payload,
  date,
}: {
  modelName: string;
  payload: any;
  date: Date;
}) => {
  agenda.schedule(date.toISOString(), modelName, payload);

  return agenda;
};
