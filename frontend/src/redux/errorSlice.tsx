import { createSlice, PayloadAction } from "@reduxjs/toolkit";

interface ErrorState {
  errorMessage: string | null;
  success: boolean | null;
  timestamp: number | null;
  /** A modal dialog shows the message itself: everything outside it is out of reach. */
  inDialog?: boolean;
}

interface ErrorStatePayload {
  errorMessage: string | null;
  success: boolean | null;
}

const initialState: ErrorState = {
  errorMessage: null,
  success: null,
  timestamp: 0
};

const errorSlice = createSlice({
  name: "error",
  initialState,
  reducers: {
    setError: (state, action: PayloadAction<ErrorStatePayload>) => {
      // A caught Error must not reach the popup as an object: React cannot render one.
      const { errorMessage } = action.payload;
      state.errorMessage =
        errorMessage === null || typeof errorMessage === "string"
          ? errorMessage
          : (errorMessage as Error | undefined)?.message ||
            "Something went wrong.";
      state.success = action.payload.success;
      state.timestamp = Date.now();
    },
    showInDialog: (state, action: PayloadAction<boolean>) => {
      state.inDialog = action.payload;
    },
    clearError: (state) => {
      state.errorMessage = null;
      state.success = null;
      state.timestamp = 0;
    }
  }
});

export const { setError, clearError, showInDialog } = errorSlice.actions;

export default errorSlice.reducer;
