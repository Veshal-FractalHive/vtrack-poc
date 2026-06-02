export const cleanResponse = (response: any) => {
  delete response.data.msg;
  delete response.data.ok;
  return response.data;
};
