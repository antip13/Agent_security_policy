// Registers all HTTP-triggered functions for the reader/planner app (Azure Functions v4
// programming model). Importing each module runs its app.http(...) registration side effect.
import "./functions/catalog";
import "./functions/discover";
import "./functions/plan";
