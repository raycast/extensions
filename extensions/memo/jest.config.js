/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
    preset: "ts-jest",
    testEnvironment: "node",
    transform: {
        "^.+\\.js$": ["ts-jest", { tsconfig: { allowJs: true } }],
    },
    transformIgnorePatterns: ["/node_modules/(?!css-what/)"],
}
