const vatRate = 20;
const currency = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 0,
});

function fee(net: number) {
  const total = (net * (100 + vatRate)) / 100;
  return {
    total,
    price: currency.format(total),
    breakdown: `${currency.format(net)} + ${vatRate}% VAT`,
  };
}

const affiliation = 1_000;
const quarterlyArrangement = 250;

export const fees = {
  candidateRegistration: fee(25),
  employerAffiliation: fee(affiliation),
  quarterlyArrangement: fee(quarterlyArrangement),
  employerSignOn: fee(affiliation + quarterlyArrangement),
};
