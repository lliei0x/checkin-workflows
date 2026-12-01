import { main } from "../../src/cli";

await main(new URL("./platforms.json", import.meta.url));
