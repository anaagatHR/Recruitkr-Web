import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { serifAccent } from "@/fonts/serifAccent";
import { services } from "@/lib/services";
import styles from "./RouteMap.module.css";

/** Which services stop on which line, in the order a company meets them. */
const lines = [
  { key: "find", name: "Find people", stops: ["recruitment", "executive-search", "campus-recruitment"] },
  { key: "flex", name: "Stay flexible", stops: ["staffing", "gig", "workforce-solutions"] },
  { key: "keep", name: "Run and keep your team", stops: ["payroll", "hr"] },
  { key: "seekers", name: "For job seekers", stops: ["career"] },
];

// A service added to lib/services without a line still gets a stop and a link.
const placed = lines.flatMap((line) => line.stops);
lines[2].stops.push(...services.filter((s) => !placed.includes(s.id)).map((s) => s.id));

/**
 * The services as a metro map: finding people and staying flexible are two routes
 * that meet at payroll and run on to end-to-end HR. A vertical line on phones and
 * tablets, a horizontal map from `lg`. Drawing the line is CSS only, so without
 * scripts, scroll timelines or motion the finished map is simply there.
 */
export default function RouteMap() {
  return (
    <div className={styles.map}>
      <p className={`${styles.promise} font-heading font-bold text-foreground`}>
        One route, from{" "}
        <span className={`${serifAccent.className} whitespace-nowrap text-[1.1em] text-primary`}>
          recruitment to retention
        </span>
      </p>

      <svg className={styles.tracks} viewBox="0 0 1200 232" fill="none" aria-hidden>
        <path className={styles.ghost} data-line="flex" d="M12 116 L116 220 Q128 232 145 232 H713 Q730 232 742 220 L846 116" />
        <path className={styles.ghost} data-line="find" d="M12 116 L116 12 Q128 0 145 0 H713 Q730 0 742 12 L846 116" />
        <path className={styles.ghost} data-line="keep" d="M846 116 H1028" />
        <path className={styles.drawn} data-line="flex" pathLength={1} d="M12 116 L116 220 Q128 232 145 232 H713 Q730 232 742 220 L846 116" />
        <path className={styles.drawn} data-line="find" pathLength={1} d="M12 116 L116 12 Q128 0 145 0 H713 Q730 0 742 12 L846 116" />
        <path className={styles.drawn} data-line="keep" pathLength={1} d="M846 116 H1028" />
        <circle className={styles.origin} cx="12" cy="116" r="11" />
      </svg>

      {lines.map((line) => (
        <section key={line.key} className={styles.line} data-line={line.key} aria-labelledby={`line-${line.key}`}>
          <h2 id={`line-${line.key}`} className={styles.name}>
            <span>{line.name}</span>
          </h2>
          <ol className={styles.stops}>
            {line.stops.map((id) => {
              const service = services.find((s) => s.id === id);
              if (!service) return null;
              return (
                <li key={id} className={styles.stop}>
                  <Link href={`/services/${id}`} className={styles.link}>
                    <span className={styles.dot} aria-hidden />
                    <h3 className="text-lg font-bold leading-7">
                      {service.cardTitle.replace(/\S+$/, "")}
                      {/* The arrow must not wrap onto a line of its own. */}
                      <span className="whitespace-nowrap">
                        {service.cardTitle.match(/\S+$/)?.[0]}
                        <ArrowRight className={styles.arrow} size={16} aria-hidden />
                      </span>
                    </h3>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{service.cardDescription}</p>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
