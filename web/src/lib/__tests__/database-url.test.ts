import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { databaseUrl } from "../database-url";

describe("Database URL", () => {
  it("drops the pgbouncer flag only for Neon's pooler", () => {
    assert.equal(
      databaseUrl("postgresql://u:p@ep-x-pooler.c-8.us-east-2.aws.neon.tech/db?sslmode=require&pgbouncer=true"),
      "postgresql://u:p@ep-x-pooler.c-8.us-east-2.aws.neon.tech/db?sslmode=require"
    );
    const other = "postgresql://u:p@db.example.com/db?pgbouncer=true";
    assert.equal(databaseUrl(other), other);
    assert.equal(databaseUrl(undefined), undefined);
  });
});
