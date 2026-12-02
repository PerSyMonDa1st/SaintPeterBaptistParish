const config = {
  schema: "./src/db/schema/*.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL || "postgres://spbp:spbp_dev_password@localhost:5433/spbp_cloud",
  },
};

export default config;
