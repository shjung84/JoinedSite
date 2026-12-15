use native_tls::{TlsConnector, TlsStream};
use serde::Serialize;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;

// 폴더당 최근 메일 상한
const LIMIT: usize = 20000;

#[derive(Serialize)]
pub struct Addr {
    name: String,
    address: String,
}

#[derive(Serialize)]
pub struct Msg {
    from: Addr,
    subject: String,
    date: Option<i64>,
    bulk: bool,
}

enum Part<'a> {
    Text(&'a str),
    Lit(&'a [u8]),
}

struct Line {
    text: String,
    lits: Vec<Vec<u8>>,
}

struct Conn {
    r: BufReader<TlsStream<TcpStream>>,
    tag: u32,
}

impl Conn {
    fn open(host: &str) -> Result<Self, String> {
        let addr = (host, 993u16)
            .to_socket_addrs()
            .map_err(|e| format!("ENOTFOUND {e}"))?
            .next()
            .ok_or("ENOTFOUND")?;
        let tcp = TcpStream::connect_timeout(&addr, Duration::from_secs(15)).map_err(|e| format!("ECONNREFUSED {e}"))?;
        tcp.set_read_timeout(Some(Duration::from_secs(90))).ok();
        let tls = TlsConnector::new().map_err(|e| e.to_string())?;
        let s = tls.connect(host, tcp).map_err(|e| format!("TLS {e}"))?;
        let mut c = Conn { r: BufReader::new(s), tag: 0 };
        let greet = c.read_line()?;
        if !greet.text.starts_with("* OK") && !greet.text.starts_with("* PREAUTH") {
            return Err(greet.text);
        }
        Ok(c)
    }

    fn raw_line(&mut self) -> Result<Vec<u8>, String> {
        let mut buf = Vec::new();
        let n = self.r.read_until(b'\n', &mut buf).map_err(|e| format!("ETIMEDOUT {e}"))?;
        if n == 0 {
            return Err("ECONNRESET 서버 연결 끊김".into());
        }
        Ok(buf)
    }

    // 리터럴 포함 응답 한 줄
    fn read_line(&mut self) -> Result<Line, String> {
        let mut text = String::new();
        let mut lits = Vec::new();
        loop {
            let raw = self.raw_line()?;
            let s = String::from_utf8_lossy(&raw).trim_end_matches(['\r', '\n']).to_string();
            if let Some(n) = literal_len(&s) {
                let head = &s[..s.rfind('{').unwrap()];
                text.push_str(head);
                let mut lit = vec![0u8; n];
                self.r.read_exact(&mut lit).map_err(|e| e.to_string())?;
                text.push_str(&format!("\u{0}LIT{}\u{0}", lits.len()));
                lits.push(lit);
            } else {
                text.push_str(&s);
                return Ok(Line { text, lits });
            }
        }
    }

    fn write(&mut self, b: &[u8]) -> Result<(), String> {
        self.r.get_mut().write_all(b).map_err(|e| e.to_string())
    }

    fn cmd(&mut self, parts: &[Part]) -> Result<Vec<Line>, String> {
        self.tag += 1;
        let tag = format!("a{}", self.tag);
        self.write(format!("{tag} ").as_bytes())?;
        for p in parts {
            match p {
                Part::Text(t) => self.write(t.as_bytes())?,
                Part::Lit(b) => {
                    self.write(format!("{{{}}}\r\n", b.len()).as_bytes())?;
                    self.r.get_mut().flush().ok();
                    loop {
                        let l = self.read_line()?;
                        if l.text.starts_with('+') {
                            break;
                        }
                        if l.text.starts_with(&tag) {
                            return Err(l.text);
                        }
                    }
                    self.write(b)?;
                }
            }
        }
        self.write(b"\r\n")?;
        self.r.get_mut().flush().ok();
        let mut out = Vec::new();
        loop {
            let l = self.read_line()?;
            if let Some(rest) = l.text.strip_prefix(&format!("{tag} ")) {
                if rest.starts_with("OK") {
                    return Ok(out);
                }
                return Err(rest.to_string());
            }
            out.push(l);
        }
    }
}

fn literal_len(s: &str) -> Option<usize> {
    let s = s.strip_suffix('}')?;
    let i = s.rfind('{')?;
    s[i + 1..].trim_end_matches('+').parse().ok()
}

fn quote(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
}

// 메일함 이름 참조
enum BoxName {
    Text(String),
    Lit(Vec<u8>),
}

fn parse_list(l: &Line) -> Option<(String, BoxName)> {
    let t = l.text.strip_prefix("* LIST ")?;
    let close = t.find(')')?;
    let flags = t[1..close].to_string();
    let rest = t[close + 1..].trim_start();
    let rest = if rest.starts_with('"') {
        let end = rest[1..].find('"')? + 2;
        rest[end..].trim_start()
    } else {
        rest.splitn(2, ' ').nth(1)?.trim_start()
    };
    let name = if let Some(i) = rest.strip_prefix("\u{0}LIT").and_then(|r| r.split('\u{0}').next()).and_then(|n| n.parse::<usize>().ok()) {
        BoxName::Lit(l.lits.get(i)?.clone())
    } else if rest.starts_with('"') {
        BoxName::Text(rest[1..rest.len() - 1].replace("\\\"", "\"").replace("\\\\", "\\"))
    } else {
        BoxName::Text(rest.to_string())
    };
    Some((flags, name))
}

fn parse_msg(header: &[u8]) -> Option<Msg> {
    let (headers, _) = mailparse::parse_headers(header).ok()?;
    let get = |k: &str| headers.iter().find(|h| h.get_key().eq_ignore_ascii_case(k)).map(|h| h.get_value());
    let from_raw = get("From").unwrap_or_default();
    let (name, address) = match mailparse::addrparse(&from_raw).ok().and_then(|l| l.extract_single_info()) {
        Some(i) => (i.display_name.unwrap_or_default(), i.addr),
        None => (String::new(), from_raw.trim_matches(['<', '>', ' ']).to_string()),
    };
    let date = get("Date").and_then(|d| mailparse::dateparse(&d).ok()).map(|s| s * 1000);
    let prec = get("Precedence").unwrap_or_default().to_lowercase();
    let bulk = get("List-Unsubscribe").is_some() || prec.contains("bulk") || prec.contains("list");
    Some(Msg { from: Addr { name, address }, subject: get("Subject").unwrap_or_default(), date, bulk })
}

pub fn scan(host: &str, email: &str, pw: &str, progress: &dyn Fn(&str)) -> Result<(Vec<Msg>, String), String> {
    let mut dbg: Vec<String> = Vec::new();
    progress("메일 서버 연결 중");
    let mut c = Conn::open(host)?;
    let creds = format!("{} {}", quote(email), quote(pw));
    let login: Vec<Part> = if email.is_ascii() && pw.is_ascii() {
        vec![Part::Text("LOGIN "), Part::Text(&creds)]
    } else {
        vec![Part::Text("LOGIN "), Part::Lit(email.as_bytes()), Part::Text(" "), Part::Lit(pw.as_bytes())]
    };
    c.cmd(&login)?;

    let boxes: Vec<(String, BoxName)> = c.cmd(&[Part::Text("LIST \"\" \"*\"")])?.iter().filter_map(parse_list).collect();
    let gmail = host.contains("gmail");
    let mut msgs = Vec::new();
    // Gmail 은 전체보관함 하나, 나머지는 보낸·임시·휴지통·스팸 뺀 폴더 전부
    let folders: Vec<&(String, BoxName)> = if gmail {
        boxes.iter().filter(|(f, _)| f.contains("\\All")).take(1).collect()
    } else {
        boxes.iter().filter(|(f, b)| !skip_box(f, b)).collect()
    };
    let inbox = (String::new(), BoxName::Text("INBOX".into()));
    let folders = if folders.is_empty() { vec![&inbox] } else { folders };
    for (fi, (_, b)) in folders.iter().enumerate() {
        let label = box_label(b);
        let ex = match b {
            BoxName::Text(t) => c.cmd(&[Part::Text(&format!("EXAMINE {}", quote(t)))]),
            BoxName::Lit(l) => c.cmd(&[Part::Text("EXAMINE "), Part::Lit(l)]),
        };
        let Ok(ex) = ex else {
            dbg.push(format!("{label}: 열기 실패"));
            continue;
        };
        let n: usize = ex
            .iter()
            .find_map(|l| l.text.strip_prefix("* ").and_then(|t| t.strip_suffix(" EXISTS")).and_then(|t| t.trim().parse().ok()))
            .unwrap_or(0);
        if n == 0 {
            dbg.push(format!("{label}: 0통"));
            continue;
        }
        let from = n.saturating_sub(LIMIT) + 1;
        let mut got = 0;
        let mut seq = from;
        while seq <= n {
            let to = (seq + 499).min(n);
            progress(&format!("{label} 읽는 중 {}/{} ({}/{})", to - from + 1, n - from + 1, fi + 1, folders.len()));
            let r = c.cmd(&[Part::Text(&format!(
                "FETCH {seq}:{to} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE LIST-UNSUBSCRIBE PRECEDENCE)])"
            ))])?;
            let batch = fetched(&r);
            got += batch.len();
            msgs.extend(batch);
            seq = to + 1;
        }
        dbg.push(format!("{label}: {n}통 중 {got}통 읽음"));
    }
    let _ = c.cmd(&[Part::Text("LOGOUT")]);
    Ok((msgs, dbg.join("\n")))
}

fn fetched(r: &[Line]) -> Vec<Msg> {
    r.iter().filter(|l| l.text.contains("FETCH")).filter_map(|l| l.lits.first().and_then(|h| parse_msg(h))).collect()
}

fn box_label(b: &BoxName) -> String {
    match b {
        BoxName::Text(t) => decode_mutf7(t),
        BoxName::Lit(l) => decode_mutf7(&String::from_utf8_lossy(l)),
    }
}

// 보낸·임시·휴지통·스팸 폴더 제외
fn skip_box(flags: &str, b: &BoxName) -> bool {
    let f = flags.to_lowercase();
    if f.contains("\\noselect") || f.contains("\\sent") || f.contains("\\drafts") || f.contains("\\trash") || f.contains("\\junk") {
        return true;
    }
    let name = box_label(b).to_lowercase();
    ["sent", "draft", "deleted", "trash", "junk", "spam", "보낸", "임시", "휴지통", "지운", "정크", "스팸"].iter().any(|k| name.contains(k))
}

// IMAP 수정 UTF-7 폴더 이름 해독
fn decode_mutf7(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        let tail = &rest[i + 1..];
        let Some(j) = tail.find('-') else {
            out.push_str(&rest[i..]);
            return out;
        };
        let enc = &tail[..j];
        if enc.is_empty() {
            out.push('&');
        } else {
            let mut bits: u32 = 0;
            let mut nbits = 0;
            let mut units: Vec<u16> = Vec::new();
            let mut bytes: Vec<u8> = Vec::new();
            for ch in enc.bytes() {
                let v = match ch {
                    b'A'..=b'Z' => ch - b'A',
                    b'a'..=b'z' => ch - b'a' + 26,
                    b'0'..=b'9' => ch - b'0' + 52,
                    b'+' => 62,
                    b',' => 63,
                    _ => continue,
                } as u32;
                bits = (bits << 6) | v;
                nbits += 6;
                if nbits >= 8 {
                    nbits -= 8;
                    bytes.push((bits >> nbits) as u8);
                    bits &= (1 << nbits) - 1;
                }
            }
            for pair in bytes.chunks(2) {
                if pair.len() == 2 {
                    units.push(u16::from_be_bytes([pair[0], pair[1]]));
                }
            }
            out.push_str(&String::from_utf16_lossy(&units));
        }
        rest = &tail[j + 1..];
    }
    out.push_str(rest);
    out
}
