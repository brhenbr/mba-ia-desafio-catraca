import { configDefaults, defineConfig } from "vitest/config";

/**
 * Arquivos cujo resultado depende de a máquina não estar disputada: limite de latência do PRD
 * (F03-A01) e o soak com zero estouro de trava (C14). Rodam um por vez, depois de todo o resto.
 * O que eles verificam não muda; muda só o que roda ao mesmo tempo.
 */
const ISOLATED = ["tests/integration/f03-latency.test.ts", "tests/integration/f03-soak.test.ts"];

export default defineConfig({
  test: {
    globalSetup: ["tests/global-setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    passWithNoTests: false,
    projects: [
      {
        extends: true,
        test: {
          name: "suite",
          include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
          exclude: [...configDefaults.exclude, ...ISOLATED],
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: { name: "isolado", include: ISOLATED, fileParallelism: false, sequence: { groupOrder: 1 } },
      },
    ],
  },
});
