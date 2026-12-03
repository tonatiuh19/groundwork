import { useEffect } from "react";
import i18n from "@/i18n";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCompanyInfo } from "@/store/slices/companySlice";

let requested = false;

/**
 * Company phone / address from Settings. The first caller loads them once per page view; the phone also
 * becomes the default {{phone}} in every translation (error messages, booking notes…).
 */
export function useCompanyInfo() {
  const dispatch = useAppDispatch();
  const info = useAppSelector((s) => s.company);
  useEffect(() => {
    if (!requested) {
      requested = true;
      void dispatch(fetchCompanyInfo());
    }
  }, [dispatch]);
  useEffect(() => {
    if (!info.loaded) return;
    const interp = (i18n.options.interpolation ||= {});
    interp.defaultVariables = { ...(interp.defaultVariables || {}), phone: info.phone, company_address: info.address };
  }, [info.loaded, info.phone, info.address]);
  return info;
}
