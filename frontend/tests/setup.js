import { provideGlobalGridOptions } from "ag-grid-community";

// Row animation finishes on a 400 ms timer. A test file can end sooner, and the
// timer then fires after jsdom is torn down ("window is not defined").
provideGlobalGridOptions({ animateRows: false });
