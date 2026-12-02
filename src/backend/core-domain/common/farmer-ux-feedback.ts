import { HttpException, HttpStatus } from '@nestjs/common';

export type SupportedFarmerLocale = 'en' | 'hi' | 'mr';

export interface MultilingualMessage {
  readonly en: string;
  readonly hi: string;
  readonly mr: string;
}

export interface FarmerFriendlyFeedback {
  readonly code: string;
  readonly message: string;
  readonly localized: MultilingualMessage;
  readonly nextStepHint: string;
}

/**
 * WU-P0-31 Mandatory Farmer-First UX Principles & Plain-Language Message Catalog
 * Ensures:
 * - Zero technical jargon (no "UUID", "tenant", "persistence", "CRS", or "PostGIS" in farmer-facing messages)
 * - Trilingual support (`en`, `hi`, `mr`) out of the box
 * - Clear, actionable guidance for every feedback banner and validation error
 */
export const FARMER_FEEDBACK_CATALOG: Readonly<
  Record<
    string,
    {
      readonly message: MultilingualMessage;
      readonly nextStepHint: MultilingualMessage;
    }
  >
> = {
  FARM_CREATED_SUCCESS: {
    message: {
      en: 'Farm created successfully.',
      hi: 'खेत सफलतापूर्वक जुड़ गया है।',
      mr: 'शेत यशस्वीरित्या तयार झाले आहे.',
    },
    nextStepHint: {
      en: 'You can now add your land parcel (7/12 survey record) to this farm.',
      hi: 'अब आप इस खेत में अपनी ज़मीन का सर्वे नंबर जोड़ सकते हैं।',
      mr: 'आता आपण या शेतात आपला ७/१२ गट क्रमांक जोडू शकता.',
    },
  },
  FARM_UPDATED_SUCCESS: {
    message: {
      en: 'Farm details saved.',
      hi: 'खेत की जानकारी सुरक्षित कर ली गई है।',
      mr: 'शेताची माहिती जतन केली आहे.',
    },
    nextStepHint: {
      en: 'Your updated farm details are active.',
      hi: 'आपकी बदली हुई जानकारी लागू हो गई है।',
      mr: 'आपली अद्ययावत माहिती लागू झाली आहे.',
    },
  },
  PARCEL_SAVED_DRAFT: {
    message: {
      en: 'Land parcel saved as draft.',
      hi: 'ज़मीन का विवरण ड्राफ्ट के रूप में सुरक्षित किया गया।',
      mr: 'जमिनीचा गट मसुदा (ड्राफ्ट) म्हणून जतन केला आहे.',
    },
    nextStepHint: {
      en: 'Confirm the boundary or attach your 7/12 document when ready.',
      hi: 'तैयार होने पर सीमा की पुष्टि करें या अपना दस्तावेज़ जोड़ें।',
      mr: 'तयार असल्यावर हद्द निश्चित करा किंवा ७/१२ कागदपत्र जोडा.',
    },
  },
  PARCEL_SAVED_PROVISIONAL: {
    message: {
      en: 'Land parcel saved for daily farming use (pending verification).',
      hi: 'दैनिक खेती के उपयोग के लिए ज़मीन सुरक्षित की गई (सत्यापन बाकी है)।',
      mr: 'दैनंदिन शेती कामासाठी गट जतन केला आहे (पडताळणी बाकी आहे).',
    },
    nextStepHint: {
      en: 'You can create crop plots right away. Marketplace selling and organic certification unlock once documents are verified.',
      hi: 'आप अभी फसल प्लॉट बना सकते हैं। दस्तावेज़ सत्यापन के बाद बाज़ार बिक्री और जैविक प्रमाणन खुल जाएंगे।',
      mr: 'आपण आताच पीक प्लॉट तयार करू शकता. कागदपत्र पडताळणीनंतर बाजार विक्री आणि सेंद्रिय प्रमाणन सुरू होईल.',
    },
  },
  PARCEL_VERIFIED_SUCCESS: {
    message: {
      en: 'Land parcel verified for full farm operations.',
      hi: 'ज़मीन का विवरण सभी कार्यों के लिए सत्यापित हो गया है।',
      mr: 'जमिनीचा गट सर्व शेती कामांसाठी पडताळला गेला आहे.',
    },
    nextStepHint: {
      en: 'This parcel is now eligible for crop plots, produce lots, and certification preparation.',
      hi: 'यह ज़मीन अब फसल प्लॉट, उपज बिक्री और प्रमाणन तैयारी के लिए तैयार है।',
      mr: 'हा गट आता पीक प्लॉट, शेतमाल विक्री आणि प्रमाणन तयारीसाठी पात्र आहे.',
    },
  },
  PARCEL_DISPUTED_RESTRICTED: {
    message: {
      en: 'This land parcel is marked under review due to an ownership or boundary dispute.',
      hi: 'स्वामित्व या सीमा विवाद के कारण यह ज़मीन समीक्षा में है।',
      mr: 'मालकी किंवा हद्दीच्या वादामुळे हा गट तपासणीखाली आहे.',
    },
    nextStepHint: {
      en: 'New plots and commercial sales are paused until the dispute is resolved.',
      hi: 'विवाद सुलझने तक नए प्लॉट और बिक्री रुकी हुई हैं।',
      mr: 'वाद मिटेपर्यंत नवीन प्लॉट आणि विक्री थांबवण्यात आली आहे.',
    },
  },
  PLOT_SAVED_SUCCESS: {
    message: {
      en: 'Cultivation plot saved.',
      hi: 'खेती का प्लॉट सुरक्षित हो गया है।',
      mr: 'लागवडीचा प्लॉट जतन झाला आहे.',
    },
    nextStepHint: {
      en: 'You can now plan your seasonal crop on this plot.',
      hi: 'अब आप इस प्लॉट पर अपनी मौसमी फसल शुरू कर सकते हैं।',
      mr: 'आता आपण या प्लॉटवर हंगामी पिकाची नोंद करू शकता.',
    },
  },
  CROP_CYCLE_CREATED_SUCCESS: {
    message: {
      en: 'Crop cycle started on your plot.',
      hi: 'आपके प्लॉट पर नई फसल शुरू हो गई है।',
      mr: 'तुमच्या प्लॉटवर नवीन पीक हंगाम सुरू झाला आहे.',
    },
    nextStepHint: {
      en: 'You can now record daily farming activities such as irrigation, fertilizer, or labour.',
      hi: 'अब आप सिंचाई, खाद या मज़दूरी जैसे दैनिक खेती के काम दर्ज कर सकते हैं।',
      mr: 'आता आपण पाणी देणे, खत किंवा मजुरी यासारखी दैनंदिन शेती कामे नोंदवू शकता.',
    },
  },
  CROP_CYCLE_UPDATED_SUCCESS: {
    message: {
      en: 'Crop cycle details updated.',
      hi: 'फसल की जानकारी अपडेट कर दी गई है।',
      mr: 'पिकाची माहिती अद्ययावत केली आहे.',
    },
    nextStepHint: {
      en: 'Your updated crop schedule is saved.',
      hi: 'आपका बदला हुआ फसल विवरण सुरक्षित है।',
      mr: 'आपले सुधारित पीक वेळापत्रक जतन केले आहे.',
    },
  },
  CROP_CYCLE_COMPLETED_SUCCESS: {
    message: {
      en: 'Crop cycle marked as harvested and completed.',
      hi: 'फसल की कटाई पूर्ण के रूप में दर्ज की गई है।',
      mr: 'पीक काढणी पूर्ण झाल्याची नोंद केली आहे.',
    },
    nextStepHint: {
      en: 'Your plot is now free to start the next seasonal crop cycle.',
      hi: 'आपका प्लॉट अब अगली फसल शुरू करने के लिए तैयार है।',
      mr: 'तुमचा प्लॉट आता पुढील हंगामातील पीक सुरू करण्यासाठी मोकळा आहे.',
    },
  },
  CROP_CYCLE_CANCELLED_SUCCESS: {
    message: {
      en: 'Crop cycle cancelled.',
      hi: 'फसल चक्र रद्द कर दिया गया है।',
      mr: 'पीक हंगाम रद्द करण्यात आला आहे.',
    },
    nextStepHint: {
      en: 'Historical records remain saved in your plot history.',
      hi: 'पुरानी जानकारी आपके प्लॉट इतिहास में सुरक्षित रहेगी।',
      mr: 'मागील नोंदी तुमच्या प्लॉट इतिहासात सुरक्षित राहतील.',
    },
  },
  FARM_ACTIVITY_RECORDED_SUCCESS: {
    message: {
      en: 'Activity saved successfully.',
      hi: 'खेती का काम आपकी फसल डायरी में दर्ज हो गया है।',
      mr: 'शेतीचे काम तुमच्या पीक डायरीत नोंदवले गेले आहे.',
    },
    nextStepHint: {
      en: 'View this entry anytime in your plot activity timeline.',
      hi: 'आप इसे कभी भी अपनी फसल गतिविधि समयरेखा में देख सकते हैं।',
      mr: 'आपण ही नोंद कधीही प्लॉटच्या कामकाज वेळपत्रकात पाहू शकता.',
    },
  },
  HARVEST_RECORDED_SUCCESS: {
    message: {
      en: 'Harvest recorded successfully for your crop.',
      hi: 'आपकी फसल की कटाई / उपज सफलतापूर्वक दर्ज हो गई है।',
      mr: 'तुमच्या पिकाची काढणी / उत्पन्न यशस्वीरित्या नोंदवले गेले आहे.',
    },
    nextStepHint: {
      en: 'You can now create one or more produce lots from this harvest to track quality and storage.',
      hi: 'अब आप गुणवत्ता और भंडारण दर्ज करने के लिए इस उपज से एक या अधिक उपज लॉट (Produce Lots) बना सकते हैं।',
      mr: 'आता आपण प्रतवारी (ग्रेड) आणि साठवणूक नोंदवण्यासाठी या काढणीतून शेतमाल लॉट तयार करू शकता.',
    },
  },
  HARVEST_UPDATED_SUCCESS: {
    message: {
      en: 'Harvest record updated.',
      hi: 'कटाई की जानकारी अपडेट कर दी गई है।',
      mr: 'काढणीची माहिती अद्ययावत केली आहे.',
    },
    nextStepHint: {
      en: 'Your harvest quantity and remaining available produce have been recalculated.',
      hi: 'आपकी कुल उपज और उपलब्ध शेष मात्रा का हिसाब अपडेट हो गया है।',
      mr: 'तुमचे एकूण उत्पन्न आणि शिल्लक शेतमालाचा हिशोब अद्ययावत झाला आहे.',
    },
  },
  PRODUCE_LOT_CREATED_SUCCESS: {
    message: {
      en: 'Produce lot created from your harvest.',
      hi: 'आपकी उपज से नया उपज लॉट (Produce Lot) बन गया है।',
      mr: 'तुमच्या काढणीतून नवीन शेतमाल लॉट तयार झाला आहे.',
    },
    nextStepHint: {
      en: 'You can record where this lot is stored (farm storage, warehouse, or cold storage) anytime.',
      hi: 'आप कभी भी दर्ज कर सकते हैं कि यह लॉट कहाँ रखा गया है (खेत गोदाम, वेयरहाउस या कोल्ड स्टोरेज)।',
      mr: 'हा शेतमाल लॉट कुठे साठवला आहे (शेत गोदाम, वखार किंवा कोल्ड स्टोरेज) हे आपण कधीही नोंदवू शकता.',
    },
  },
  PRODUCE_LOT_UPDATED_SUCCESS: {
    message: {
      en: 'Produce lot details saved.',
      hi: 'उपज लॉट की जानकारी सुरक्षित कर ली गई है।',
      mr: 'शेतमाल लॉटची माहिती जतन केली आहे.',
    },
    nextStepHint: {
      en: 'Your updated produce lot grade, quantity, and status are active.',
      hi: 'आपकी बदली हुई ग्रेड, मात्रा और स्थिति लागू हो गई है।',
      mr: 'आपली सुधारित प्रतवारी, प्रमाण आणि स्थिती लागू झाली आहे.',
    },
  },
  PRODUCE_LOT_STORAGE_UPDATED_SUCCESS: {
    message: {
      en: 'Produce storage details updated.',
      hi: 'उपज भंडारण (स्टोरेज) की जानकारी सुरक्षित हो गई है।',
      mr: 'शेतमाल साठवणूक (स्टोरेज) माहिती जतन झाली आहे.',
    },
    nextStepHint: {
      en: 'This produce lot is now tracked in your farm storage inventory.',
      hi: 'यह उपज लॉट अब आपके भंडारण स्टॉक में दिखाई देगा।',
      mr: 'हा शेतमाल लॉट आता तुमच्या साठवणूक साठ्यात दिसून येईल.',
    },
  },
  AUTH_OTP_SENT_SUCCESS: {
    message: {
      en: 'Verification OTP sent to your mobile number.',
      hi: 'आपके मोबाइल नंबर पर सत्यापन ओटीपी (OTP) भेजा गया है।',
      mr: 'तुमच्या मोबाईल नंबरवर पडताळणी ओटीपी (OTP) पाठवला आहे.',
    },
    nextStepHint: {
      en: 'Enter the 6-digit verification code to sign in to your farm workspace.',
      hi: 'अपने खेत खाते में लॉगिन करने के लिए 6 अंकों का कोड दर्ज करें।',
      mr: 'तुमच्या शेत खात्यात प्रवेश करण्यासाठी ६ अंकी ओटीपी प्रविष्ट करा.',
    },
  },
  AUTH_LOGIN_VERIFIED_SUCCESS: {
    message: {
      en: 'Signed in to your KrishiSetu farm workspace.',
      hi: 'कृषिसेतु खेत खाते में आपका स्वागत है।',
      mr: 'कृषिसेतू शेत खात्यात आपले स्वागत आहे.',
    },
    nextStepHint: {
      en: 'Your saved farms, land parcels, plots, crops, and produce lots are ready.',
      hi: 'आपके सुरक्षित खेत, ज़मीन, प्लॉट, फसलें और उपज लॉट तैयार हैं।',
      mr: 'तुमची जतन केलेली शेते, गट, प्लॉट, पिके आणि शेतमाल लॉट तयार आहेत.',
    },
  },
  AUTH_LOGOUT_SUCCESS: {
    message: {
      en: 'You have been signed out safely.',
      hi: 'आप सुरक्षित रूप से लॉगआउट हो गए हैं।',
      mr: 'तुम्ही सुरक्षितपणे लॉगआउट झाला आहात.',
    },
    nextStepHint: {
      en: 'Your farm records remain safely stored for your next sign-in.',
      hi: 'आपका खेत रिकॉर्ड अगली बार लॉगिन करने के लिए सुरक्षित है।',
      mr: 'तुमच्या शेताची सर्व माहिती पुढील लॉगिनसाठी सुरक्षित ठेवली आहे.',
    },
  },
  WORKSPACE_SWITCHED_SUCCESS: {
    message: {
      en: 'Switched to the selected farmer workspace.',
      hi: 'चयनित किसान खाते पर स्विच किया गया।',
      mr: 'निवडलेल्या शेतकरी खात्यावर स्विच केले आहे.',
    },
    nextStepHint: {
      en: 'All farms, parcels, plots, crops, and produce now reflect this workspace.',
      hi: 'अब सभी खेत, प्लॉट, फसलें और उपज इस खाते के अनुसार दिखाई देंगे।',
      mr: 'आता सर्व शेते, गट, प्लॉट आणि पिके या खात्यानुसार दिसतील.',
    },
  },
  VOICE_DRAFT_TRANSCRIBED_SUCCESS: {
    message: {
      en: 'Voice note converted to text draft.',
      hi: 'आवाज़ से टेक्स्ट ड्राफ्ट तैयार हो गया है।',
      mr: 'आवाजाचे मजकूर मसुद्यात (ड्राफ्ट) रूपांतर झाले आहे.',
    },
    nextStepHint: {
      en: 'Please review or edit the text below before confirming.',
      hi: 'कृपया पुष्टि करने से पहले नीचे दिए गए टेक्स्ट की जांच या सुधार करें।',
      mr: 'कृपया निश्चित करण्यापूर्वी खालील मजकूर तपासा किंवा दुरुस्त करा.',
    },
  },
  FARM_STAFF_ASSIGNED_SUCCESS: {
    message: {
      en: 'Farm member or worker added successfully.',
      hi: 'खेत सदस्य या कामगार सफलतापूर्वक जोड़ दिया गया है।',
      mr: 'शेत सदस्य किंवा कामगार यशस्वीरित्या जोडला गेला आहे.',
    },
    nextStepHint: {
      en: 'They can now sign in with their own mobile number and OTP to access this farm.',
      hi: 'वे अब अपने मोबाइल नंबर और ओटीपी (OTP) से लॉगिन करके इस खेत पर काम कर सकते हैं।',
      mr: 'ते आता त्यांच्या स्वतःच्या मोबाईल नंबर आणि ओटीपीने लॉगिन करून या शेताचे काम पाहू शकतात.',
    },
  },
  FARM_STAFF_UPDATED_SUCCESS: {
    message: {
      en: 'Farm member permissions updated.',
      hi: 'खेत सदस्य की अनुमतियां अपडेट कर दी गई हैं।',
      mr: 'शेत सदस्याचे अधिकार अद्ययावत केले आहेत.',
    },
    nextStepHint: {
      en: 'Updated farm access rules take effect immediately.',
      hi: 'बदले हुए अधिकार तुरंत लागू हो गए हैं।',
      mr: 'बदललेले शेत अधिकार तात्काळ लागू झाले आहेत.',
    },
  },
  FARM_STAFF_REVOKED_SUCCESS: {
    message: {
      en: 'Farm access revoked for this member.',
      hi: 'इस सदस्य की खेत पहुंच (Access) समाप्त कर दी गई है।',
      mr: 'या सदस्याचा शेत प्रवेश बंद करण्यात आला आहे.',
    },
    nextStepHint: {
      en: 'They can no longer view or record activities on this farm.',
      hi: 'अब वे इस खेत की जानकारी नहीं देख सकते और न ही काम दर्ज कर सकते हैं।',
      mr: 'आता ते या शेताची माहिती पाहू शकत नाहीत किंवा काम नोंदवू शकत नाहीत.',
    },
  },
  ACTIVITY_PHOTO_UPLOADED_SUCCESS: {
    message: {
      en: 'Photo uploaded successfully.',
      hi: 'फ़ोटो सफलतापूर्वक अपलोड हो गई है।',
      mr: 'फोटो यशस्वीरित्या अपलोड झाला आहे.',
    },
    nextStepHint: {
      en: 'Your field photo is safely stored with this activity record.',
      hi: 'आपकी खेत की फ़ोटो इस गतिविधि रिकॉर्ड के साथ सुरक्षित है।',
      mr: 'तुमचा शेतातील फोटो या कामाच्या नोंदीसोबत सुरक्षित जतन केला आहे.',
    },
  },
};

export function buildFarmerFeedback(
  code: keyof typeof FARMER_FEEDBACK_CATALOG,
  locale: SupportedFarmerLocale = 'en'
): FarmerFriendlyFeedback {
  const entry = FARMER_FEEDBACK_CATALOG[code];
  return {
    code,
    message: entry.message[locale] ?? entry.message.en,
    localized: entry.message,
    nextStepHint: entry.nextStepHint[locale] ?? entry.nextStepHint.en,
  };
}

/**
 * Throws an HTTP exception formatted for RFC 9457 Problem Details with
 * plain, understandable farmer-facing guidance (`detail`) rather than cryptic system jargon.
 */
export function throwFarmerDomainError(params: {
  status: HttpStatus;
  errorCode: string;
  title: string;
  farmerFriendlyDetail: string;
}): never {
  throw new HttpException(
    {
      title: params.title,
      detail: params.farmerFriendlyDetail,
      errorCode: params.errorCode,
    },
    params.status
  );
}
