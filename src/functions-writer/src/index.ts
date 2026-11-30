// Registers all HTTP-triggered functions for the isolated deployment worker app (Azure Functions
// v4 programming model). Importing each module runs its app.http(...) registration side effect.
import "./functions/approvals";
import "./functions/deploy";
import "./functions/verify";
import "./functions/reportOnly";
import "./functions/recover";
