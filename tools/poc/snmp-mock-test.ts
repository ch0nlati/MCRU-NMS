import snmp from "net-snmp";
import { pollSnmpSystem } from "../../apps/api/src/snmpCollector.ts";

const agent = snmp.createAgent({ port: 2161, disableAuthorization: true }, () => {});
const mib = agent.getMib();
mib.registerProviders([
  { name: "sysDescr", type: snmp.MibProviderType.Scalar, oid: "1.3.6.1.2.1.1.1", scalarType: snmp.ObjectType.OctetString, maxAccess: snmp.MaxAccess["read-only"] },
  { name: "sysName", type: snmp.MibProviderType.Scalar, oid: "1.3.6.1.2.1.1.5", scalarType: snmp.ObjectType.OctetString, maxAccess: snmp.MaxAccess["read-only"] },
  { name: "sysUpTime", type: snmp.MibProviderType.Scalar, oid: "1.3.6.1.2.1.1.3", scalarType: snmp.ObjectType.TimeTicks, maxAccess: snmp.MaxAccess["read-only"] },
  { name: "ifNumber", type: snmp.MibProviderType.Scalar, oid: "1.3.6.1.2.1.2.1", scalarType: snmp.ObjectType.Integer, maxAccess: snmp.MaxAccess["read-only"] },
]);
mib.setScalarValue("sysDescr", "Demo SNMP Agent");
mib.setScalarValue("sysName", "demo-agent");
mib.setScalarValue("sysUpTime", 12345);
mib.setScalarValue("ifNumber", 4);
await new Promise((r) => setTimeout(r, 300));
const info = await pollSnmpSystem("127.0.0.1", "public", 2161);
console.log(JSON.stringify(info));
await new Promise<void>((resolve) => agent.close(() => resolve()));

