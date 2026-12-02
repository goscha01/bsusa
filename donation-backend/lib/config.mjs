import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";

const ssm = new SSMClient({});
const cache = new Map();

export async function getParam(name) {
  if (cache.has(name)) return cache.get(name);
  const r = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  const value = r.Parameter?.Value;
  if (!value) throw new Error(`SSM parameter ${name} is empty`);
  cache.set(name, value);
  return value;
}
