import React, { useState } from 'react';
import { Mail, MapPin, Send } from 'lucide-react';
import PageHero from '../PageHero';
import SeoHead from '../SeoHead';
import { useDict } from '../../lib/i18n';

export default function ContactPage() {
  const dict = useDict();
  const t = dict.pages.contact;
  const reasonOpts = t.reasonOptions;
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    reason: 'general',
    message: '',
  });
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const subject = encodeURIComponent(`Website inquiry — ${formData.reason}`);
    const body = encodeURIComponent(
      `From: ${formData.name} <${formData.email}>\nReason: ${formData.reason}\n\n${formData.message}`
    );
    window.location.href = `mailto:info@betterstartusa.org?subject=${subject}&body=${body}`;
    setSubmitted(true);
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const labelClass = 'text-sm font-bold text-navy';

  return (
    <>
      <SeoHead pagePath="/contact" title={t.title} description={t.description} />

      <PageHero eyebrow={t.heroEyebrow} title={t.heroTitle} intro={t.heroIntro} />

      <section>
        <div className="container-page pt-20 pb-24 flex flex-wrap items-start gap-x-16 gap-y-12">
          <div className="flex-[999_1_540px] min-w-0 flex flex-col gap-6">
            <div className="flex flex-col gap-2.5">
              <h2 className="text-[32px] font-extrabold tracking-tight text-navy">{t.formHeading}</h2>
              <p className="leading-relaxed text-slate">
                {t.formIntroPrefix}
                <a href="mailto:info@betterstartusa.org" className="font-bold text-navy hover:underline">
                  info@betterstartusa.org
                </a>
                {t.formIntroSuffix}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="bg-mist rounded-[20px] p-6 md:p-9 flex flex-col gap-5">
              <div className="flex flex-wrap gap-5">
                <div className="flex-[1_1_220px] flex flex-col gap-2">
                  <label htmlFor="name" className={labelClass}>{t.nameLabel}</label>
                  <input type="text" id="name" name="name" value={formData.name} onChange={handleChange} required className="input-field" />
                </div>
                <div className="flex-[1_1_220px] flex flex-col gap-2">
                  <label htmlFor="email" className={labelClass}>{t.emailLabel}</label>
                  <input type="email" id="email" name="email" value={formData.email} onChange={handleChange} required className="input-field" />
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="reason" className={labelClass}>{t.reasonLabel}</label>
                <select id="reason" name="reason" value={formData.reason} onChange={handleChange} className="input-field">
                  <option value="general">{reasonOpts.general}</option>
                  <option value="join-a-program">{reasonOpts['join-a-program']}</option>
                  <option value="volunteer">{reasonOpts.volunteer}</option>
                  <option value="donate">{reasonOpts.donate}</option>
                  <option value="partner">{reasonOpts.partner}</option>
                  <option value="press">{reasonOpts.press}</option>
                </select>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="message" className={labelClass}>{t.messageLabel}</label>
                <textarea id="message" name="message" value={formData.message} onChange={handleChange} rows={6} required className="input-field resize-y" />
              </div>
              <div>
                <button type="submit" className="btn-primary text-base py-4 px-7">
                  <Send className="w-[18px] h-[18px]" aria-hidden="true" />
                  {t.submitButton}
                </button>
              </div>
              {submitted && (
                <p className="text-sm text-slate" role="status">
                  {t.submittedPrefix}
                  <a href="mailto:info@betterstartusa.org" className="font-bold text-navy hover:underline">info@betterstartusa.org</a>
                  {t.submittedSuffix}
                </p>
              )}
            </form>
          </div>

          <aside className="flex-[1_1_320px] flex flex-col gap-4">
            <h2 className="eyebrow text-red mb-1">{t.directEyebrow}</h2>
            <div className="border border-line rounded-2xl p-7 flex flex-col gap-2.5">
              <div className="flex items-center gap-3">
                <Mail className="w-6 h-6 text-red" aria-hidden="true" />
                <h3 className="text-lg font-extrabold text-navy">{t.emailHeading}</h3>
              </div>
              <a href="mailto:info@betterstartusa.org" className="text-xl font-extrabold text-navy hover:underline">
                info@betterstartusa.org
              </a>
              <p className="text-[15px] leading-relaxed text-slate">{t.emailBody}</p>
            </div>
            <div className="border border-line rounded-2xl p-7 flex flex-col gap-2.5">
              <div className="flex items-center gap-3">
                <MapPin className="w-6 h-6 text-red" aria-hidden="true" />
                <h3 className="text-lg font-extrabold text-navy">{t.addressHeading}</h3>
              </div>
              <p className="leading-relaxed">
                {t.addressBody1}
                <br />
                {t.addressBody2}
                <br />
                {t.addressBody3}
                <br />
                {t.addressBody4}
              </p>
              <p className="text-sm leading-relaxed text-slate">{t.addressNote}</p>
            </div>
            <div className="bg-mist rounded-2xl p-7 flex flex-col gap-2">
              <h3 className="text-lg font-extrabold text-navy">{t.orgHeading}</h3>
              <p className="text-[15px] leading-[1.7]">
                <strong>{t.orgLegalLabel}</strong> {t.orgLegalValue}
                <br />
                <strong>{t.orgStateLabel}</strong> {t.orgStateValue}
                <br />
                <strong>{t.orgEinLabel}</strong> {t.orgEinValue}
                <br />
                <strong>{t.orgTaxLabel}</strong> {t.orgTaxValue}
              </p>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
