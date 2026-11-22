#!/usr/bin/env bash
# Download the SEC data the history builder needs into ./sec (run from an empty working directory).
# SEC asks automated clients to identify themselves; set UA to your own contact string.
set -euo pipefail
UA="${UA:-research-client admin@example.com}"
mkdir -p sec/xbrl sec/docs
curl -s -H "User-Agent: $UA" -o sec/companyfacts.json https://data.sec.gov/api/xbrl/companyfacts/CIK0001045810.json
curl -s -H "User-Agent: $UA" -o sec/submissions.json https://data.sec.gov/submissions/CIK0001045810.json
python3 - <<'EOF'
import json
s=json.load(open('sec/submissions.json'))['filings']['recent']
out=sorted((s['reportDate'][i],s['form'][i],s['accessionNumber'][i],s['primaryDocument'][i]) for i in range(len(s['form'])) if s['form'][i] in ('10-Q','10-K') and s['reportDate'][i]>='2022-01-01')
json.dump(out,open('sec/periodic.json','w'))
for rd,f,acc,doc in out: print(rd, acc.replace('-',''), doc.replace('.htm','_htm.xml'))
EOF
python3 -c "
import json
for rd,f,acc,doc in json.load(open('sec/periodic.json')): print(rd, acc.replace('-',''), doc.replace('.htm','_htm.xml'))
" | while read rd a x; do
  curl -s -H "User-Agent: $UA" -o "sec/xbrl/$rd.xml" "https://www.sec.gov/Archives/edgar/data/1045810/$a/$x"; sleep 0.2
done
echo "Done. Next: python3 <tools>/build_data.py && python3 <tools>/dims.py && python3 <tools>/dims2.py && python3 <tools>/build_history.py"
