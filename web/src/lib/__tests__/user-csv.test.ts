import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { csvCell, parseUserCsv } from "../user-csv";
import { generateTempPassword } from "../temp-password";

describe("User CSV", () => {
  it("reads rows with or without a header and reports bad lines", () => {
    const { users, errors } = parseUserCsv(
      '\uFEFFemail,name,role\r\nA@x.com,"Roy, Asha",Admin\r\nb@x.com,Bo Li,\r\nbad,Cy,\r\n'
    );
    assert.deepEqual(users, [
      { name: "Roy, Asha", email: "a@x.com", role: "ADMIN" },
      { name: "Bo Li", email: "b@x.com", role: "WAREHOUSE_MANAGER" },
    ]);
    assert.equal(errors.length, 1);
    assert.equal(parseUserCsv("Dev;d@x.com").users[0]?.email, "d@x.com");
  });

  it("neutralises spreadsheet formulas and makes usable passwords", () => {
    assert.equal(csvCell("=1+1"), '"\'=1+1"');
    assert.match(generateTempPassword(), /^[a-km-zA-HJ-NP-Z2-9]{10}$/);
  });
});
