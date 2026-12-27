/* Fictional sample letters. Dates are generated relative to today so the demo always looks live. */
(function (root) {
  'use strict';
  const long = (n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  };

  const SAMPLES = [
    {
      id: 'rent',
      label: 'Eviction warning',
      build: () => `NOTICE TO PAY RENT OR QUIT

Date: ${long(-3)}

To: Jordan Rivera and all other occupants
Premises: 214 Alder Street, Apt 3B

Dear Tenant,

Pursuant to the terms of your lease agreement, the lessor hereby notifies you that your account is delinquent. As of ${long(-3)}, rent in the amount of $1,450.00 is in arrears, and a late fee of $75.00 has accrued.

You are required to remit the full balance of $1,525.00 on or before ${long(5)}. Payment may be made via money order or certified check delivered to the management office at 100 Main Street, Monday through Friday, 9:00 a.m. to 5:00 p.m.

In the event that you fail to cure the default by the aforementioned date, the lessor may commence eviction proceedings, and you may be liable for court costs and additional fees. Failure to vacate the premises subsequent to a court judgment may result in removal by the sheriff.

If you believe this notice was sent in error or you wish to discuss a payment arrangement, please contact the management office at (555) 014-2290 or rentoffice@alderstreetapts.example prior to the deadline.

Sincerely,
Alder Street Property Management`,
    },
    {
      id: 'benefits',
      label: 'Benefits renewal',
      build: () => `MAPLE COUNTY HUMAN SERVICES
Notice of Recertification Requirement

Date: ${long(-6)}
Case Number: 00-482913

Your food and medical assistance benefits are scheduled to expire on ${long(12)}. In order to continue receiving benefits without interruption, you must complete the recertification process prior to that date.

You are required to submit the enclosed recertification form along with verification of all household income, proof of residence, and documentation of any childcare expenses. Documents may be returned by mail, uploaded at www.maplecounty.example/benefits, or brought to any county service center.

An interview is scheduled for ${long(4)} at 10:30 a.m. You must call (555) 010-7744 to reschedule if you are unable to attend. Failure to appear for the interview may result in a determination of ineligibility and the discontinuation of your benefits.

If a determination is made that you have received an overpayment, you may be liable for repayment. You have the right to appeal any decision within 30 days of the date of this notice. Questions may be directed to your caseworker at benefits@maplecounty.example.`,
    },
    {
      id: 'medical',
      label: 'Medical statement',
      build: () => `Explanation of Benefits
THIS IS NOT A BILL

Patient: Sam Okafor
Provider: Lakeside Imaging Center (out-of-network)
Date of service: ${long(-40)}

Total charged by provider: $2,180.00
Amount allowed by your plan: $640.00
Plan paid: $0.00
Applied to your deductible: $640.00
Amount you may owe the provider: $1,540.00

Your claim was adjudicated and processed under your out-of-network benefits. Because the service was rendered by an out-of-network provider, the amount in excess of the allowed amount is not covered, and the provider may bill you for the difference.

If you disagree with this determination, you may file an appeal within 180 days of the date of this notice. Your appeal must include a copy of this statement and any supporting medical records. Send appeals to Appeals Department, PO Box 4410, or call the number on the back of your member card.`,
    },
    {
      id: 'scam',
      label: 'Suspicious notice',
      build: () => `FINAL NOTICE - FEDERAL DEBT RECOVERY UNIT

Dear Customer,

Our records show an unpaid balance of $489.00 on your account. Immediate payment is required within 24 hours to avoid a warrant for your arrest and legal action.

You must pay today using gift cards (Google Play or iTunes) and read the card numbers to our officer at (555) 018-3321. Do not tell anyone about this notice. Do not discuss it with your bank.

You can also verify your identity and pay at http://bit.ly/pay-now-482 using your Social Security number.

Officer J. Miller
debt.recovery.unit@gmail.com`,
    },
  ];

  if (typeof module !== 'undefined' && module.exports) module.exports = SAMPLES;
  root.PlainlySamples = SAMPLES;
})(typeof globalThis !== 'undefined' ? globalThis : this);
