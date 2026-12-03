import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { api } from "@/lib/api";

/** Company phone + address from Settings (office_phone / office_address): one source for the whole site. */
export type CompanyInfo = { phone: string; phone_tel: string; address: string };

export const fetchCompanyInfo = createAsyncThunk("company/fetch", async () => (await api.get<{ ok: true } & CompanyInfo>("/public/company")).data);

const slice = createSlice({
  name: "company",
  initialState: { phone: "", phone_tel: "", address: "", loaded: false } as CompanyInfo & { loaded: boolean },
  reducers: {},
  extraReducers: (b) => {
    b.addCase(fetchCompanyInfo.fulfilled, (s, a) => {
      s.phone = a.payload.phone;
      s.phone_tel = a.payload.phone_tel;
      s.address = a.payload.address;
      s.loaded = true;
    });
  },
});
export default slice.reducer;
