import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { setError } from "../redux/errorSlice";

/** Says what an account is needed for and leads to sign-up: how a locked control answers. */
export const useAskForAccount = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  return (errorMessage: string) => {
    dispatch(setError({ errorMessage, success: false }));
    navigate("/auth/signup");
  };
};
