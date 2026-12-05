const config = {
  plugins: {
    '@tailwindcss/postcss': {},
    [`${process.cwd()}/tooling/postcss/remove-invalid-css-declarations.cjs`]: {},
  },
};

export default config;
