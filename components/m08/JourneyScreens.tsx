import s from "./Journey.module.css";

// Static miniatures of ExampleWebApp and ExampleCrmAdmin. No inputs, network
// activity or live records. The initial pair is also the no-script fallback.
export function Visit({ ready }: { ready: boolean }) {
  return (
    <svg viewBox="0 0 168 236" preserveAspectRatio="none" className={s.screen}>
      <text x="12" y="14" fontSize="12" fontWeight="750">Example Home Repairs</text>
      <text x="12" y="27" fontSize="10">Request a visit</text>
      <rect x="12" y="35" width="144" height="4" rx="2" fill="#d9e4ef" />
      <rect x="12" y="35" width="48" height="4" rx="2" fill="#0470b4" />
      <g className={s.service}>
        <text x="12" y="60" fontSize="9" fill="#035b94" fontWeight="700">STEP 1 OF 3</text>
        <text x="12" y="79" fontSize="14" fontWeight="750">What do you need?</text>
        {["Tap repair", "Wiring check", "Wall painting"].map((label, i) => (
          <g key={label} transform={`translate(12 ${90 + i * 34})`}>
            <rect width="144" height="27" rx="5" fill={i ? "white" : "#eaf6fd"} stroke={i ? "#d7e1eb" : "#0470b4"} />
            <text x="9" y="18" fontWeight="650">{label}</text>
            <circle cx="130" cy="13.5" r="5" stroke="#0470b4" fill={i ? "white" : "#0470b4"} />
            {!i && <path d="M127 13l2 2 4-4" stroke="white" fill="none" strokeWidth="1.4" />}
          </g>
        ))}
        <Action label="Continue" />
      </g>
      {ready && <>
        <rect className={s.progress} x="12" y="35" width="144" height="4" rx="2" fill="#0470b4" />
        <g className={s.review}>
          <text x="12" y="63" fontSize="14" fontWeight="750">Check your request</text>
          {[["Name", "Anita (sample)"], ["Service", "Tap repair"], ["Preferred day", "Saturday"], ["Preferred time", "Morning"]].map(([name, value], i) => (
            <g key={name} transform={`translate(12 ${75 + 30 * i})`}>
              <text y="9" fontSize="9" fill="#40536b">{name}</text>
              <text y="22" fontWeight="700">{value}</text>
              <path d="M0 26H144" stroke="#d7e1eb" />
            </g>
          ))}
          <Action label="Send request (demo)" />
        </g>
        <g className={s.result} textAnchor="middle">
          <circle cx="84" cy="82" r="23" stroke="#176747" strokeWidth="2" fill="#eaf9f2" />
          <path d="M73 82l7 7 15-16" fill="none" stroke="#176747" strokeWidth="4" strokeLinecap="round" />
          <text x="84" y="130" fontSize="16" fontWeight="750">Demo result</text>
          <text x="84" y="148">Nothing was submitted.</text>
          <rect x="12" y="159" width="144" height="35" rx="5" fill="#eaf6fd" />
          <text x="84" y="173" fontSize="10">Example reference:</text>
          <text x="84" y="187" fontWeight="750">EXAMPLE-001</text>
          <Action label="Start again" />
        </g>
      </>}
    </svg>
  );
}

function Action({ label }: { label: string }) {
  return <>
    <rect x="12" y="202" width="144" height="28" rx="6" fill="#0470b4" />
    <text x="84" y="220" fontWeight="700" textAnchor="middle" fill="white">{label}</text>
  </>;
}

const visits = [
  ["Ravi · Wiring check", "East · Monday afternoon"],
  ["Lakshmi · Drain cleaning", "Central · Sunday afternoon"],
  ["Joseph · Ceiling fan fitting", "North · Monday morning"],
  ["Arjun · Bathroom tap fitting", "Central · Saturday evening"],
];

export function Business({ ready }: { ready: boolean }) {
  return (
    <svg className={s.screen} viewBox="0 0 492 304" preserveAspectRatio="none">
      <rect width="492" height="304" fill="#f5f8fc" />
      <g className={s.sidebar}>
        <rect width="107" height="304" fill="#122740" />
        <g fill="white" fontWeight="650">
          <text x="12" y="22">Example Home</text>
          <text x="12" y="36">Repairs</text>
          <text x="12" y="53" opacity=".65">Admin</text>
          <rect className={s.schedule} x="7" y="108" width="93" height="32" rx="5" fill="#2a4b6a" />
          {ready && <rect className={s.requests} x="7" y="72" width="93" height="32" rx="5" fill="#2a4b6a" />}
          <text x="16" y="92">Requests</text>
          <text x="16" y="128">Schedule</text>
          <text x="16" y="164">Customers</text>
        </g>
      </g>
      <g className={s.mobileNav} fill="white" fontWeight="650">
        <rect width="492" height="31" fill="#122740" />
        <rect className={s.schedule} x="165" y="2" width="162" height="27" rx="4" fill="#2a4b6a" />
        {ready && <rect className={s.requests} x="1" y="2" width="162" height="27" rx="4" fill="#2a4b6a" />}
        <text x="56" y="20">Requests</text>
        <text x="220" y="20">Schedule</text>
        <text x="383" y="20">Customers</text>
      </g>
      <g className={s.work}>
        <g className={s.summary}>
          <text className={s.schedule} x="122" y="28" fontSize="20" fontWeight="750">Schedule</text>
          {ready && <text className={s.requests} x="122" y="28" fontSize="20" fontWeight="750">Requests</text>}
          <text x="122" y="45" fill="#40536b">Sample records. Nothing is saved.</text>
          <rect x="349" y="14" width="129" height="28" rx="6" fill="white" stroke="#d7e1eb" />
          <text x="362" y="32" fontSize="10" fontWeight="650">Reset sample records</text>
          {["New", "Visits planned", "Done"].map((label, i) => (
            <g key={label} transform={`translate(${122 + i * 92} 57)`}>
              <rect width="86" height="50" rx="6" fill="white" stroke="#d7e1eb" />
              <text x="8" y="17" fontSize="10" fill="#40536b">{label}</text>
              <text x="10" y="40" fontWeight="750" fontSize="19">{[3, 4, 3][i]}</text>
            </g>
          ))}
        </g>
        <g className={s.schedule}>
          <text x="122" y="130" fontWeight="700" fontSize="14">Planned visits</text>
          {visits.map(([name, time], i) => (
            <g key={name} transform={`translate(122 ${140 + i * 40})`}>
              <rect width="356" className={s.row} height="36" rx="4" fill="white" stroke="#d7e1eb" />
              <text x="9" y="15" fontWeight="700">{name}</text>
              <text x="9" y="28" fill="#40536b" fontSize="10">{time}</text>
            </g>
          ))}
        </g>
        {ready && <g className={s.requests}>
          <rect x="122" y="119" width="356" className={s.row} height="41" rx="5" fill="#eaf6fd" />
          <rect className={`${s.arrival} ${s.row}`} x="122" y="119" width="356" height="41" rx="5" strokeWidth="3" />
          <text x="132" y="144" fontSize="14" fontWeight="750">Anita</text>
          <text x="192" y="144" fontSize="13">Tap repair</text>
          <text x="276" y="144" fontWeight="700" fill="#035b94">New</text>
          <g className={s.list}>
            {["Ravi · Wiring check", "Meena · Wall painting", "Farhan · Switch replacement"].map((name, i) => (
              <g key={name} transform={`translate(122 ${167 + i * 41})`}>
                <rect width="356" className={s.row} height="38" rx="4" fill="white" stroke="#d7e1eb" />
                <text x="10" y="23" fontWeight="650">{name}</text>
              </g>
            ))}
          </g>
          <g className={s.details}>
            <rect x="122" y="166" width="356" className={s.row} height="132" rx="5" fill="white" stroke="#d7e1eb" />
            <text x="132" y="186" fontWeight="750" fontSize="14">Request details</text>
            <text x="132" y="204" fontWeight="700" fill="#035b94">EXAMPLE-001</text>
            {["Customer", "Job", "Area", "Preferred time"].map((label, i) => (
              <g key={label} transform={`translate(132 ${225 + 19 * i})`}>
                <text fill="#40536b">{label}</text>
                <text x="88" fontWeight="700">{["Anita", "Tap repair", "North", "Saturday morning"][i]}</text>
              </g>
            ))}
          </g>
        </g>}
      </g>
    </svg>
  );
}
